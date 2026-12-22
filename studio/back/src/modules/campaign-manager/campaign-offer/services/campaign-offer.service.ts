import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { join, relative } from 'path';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { ContentRewardsBrowserService } from 'src/infrastructure/content-rewards-browser/services/content-rewards-browser.service';
import { CrCampaign } from 'src/infrastructure/content-rewards-browser/types/cr-campaign.type';
import { FootageService } from 'src/infrastructure/footage/services/footage.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';
import { CampaignService } from '../../campaign/services/campaign.service';
import { CampaignOfferRepository } from '../repositories/campaign-offer.repository';
import { CampaignOfferStatusEnum } from '../enums/campaign-offer-status.enum';
import { CampaignOffer } from '../models/campaign-offer.model';
import { CampaignOfferConfig } from '../types/campaign-offer-config.type';
import {
    OFFER_AUTO_MIN_SCORE,
    OFFER_DECISION_SCHEMA,
    OFFER_MAX_PER_SCAN,
    OFFER_MAX_SPENT_PERCENT,
    OFFER_MIN_BUDGET_LEFT_CENTS,
    OUR_PLATFORMS,
} from '../constants/campaign-offer.constants';

type EvaluateJob = { offerIds: number[] };
type JoinJob = { offerId: number };
type Decision = { offers: { id: number; fit: boolean; kind: 'footage' | 'streamer' | 'other'; score: number; reasonRu: string; config: CampaignOfferConfig | null }[] };

const LINK_RE = /https?:\/\/[^\s"'<>)\]]+/g;

/**
 * Scout ищет кампании Content Rewards: раз в день смотрит Discover (и то, куда аккаунт уже вступил,
 * но Studio не делает клипы), агент оценивает и настраивает. Подходящий «монтаж из футажа» в режиме
 * «сам» Studio подключает: вступает в кампанию, качает официальный футаж, заводит кампанию — дальше
 * клипы идут как обычно, через модерацию.
 */
@Injectable()
export class CampaignOfferService implements OnModuleInit {
    private readonly logger = new Logger(CampaignOfferService.name);

    constructor(
        private readonly configService: ConfigService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly crBrowser: ContentRewardsBrowserService,
        private readonly footageService: FootageService,
        private readonly telegramService: TelegramService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly settingService: SettingService,
        private readonly campaignService: CampaignService,
        private readonly offerRepository: CampaignOfferRepository,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.CAMPAIGN_DISCOVER, () => this.discover());
        this.agentJobRegistryService.register(AGENT_JOB.CAMPAIGN_SCOUT, (data: EvaluateJob, job) => this.evaluate(data, job));
        this.mechJobRegistryService.register(MECH_JOB.CAMPAIGN_JOIN, (data: JoinJob) => this.join(data));
    }

    @Cron('45 8 * * *', { name: CRON_TASK.CAMPAIGN_SCOUT, timeZone: 'Europe/Kiev' })
    async onSchedule() {
        if (await this.settingService.agentsPaused()) return;
        await this.scan();
    }

    async list() {
        return { mode: await this.settingService.campaignScoutMode(), offers: await this.offerRepository.findRecent() };
    }

    async scan() {
        const job = await this.mechQueueService.enqueue(MECH_JOB.CAMPAIGN_DISCOVER, {}, { jobId: `campaign-discover-${Date.now()}`, attempts: 1 });
        return { jobId: job.id };
    }

    async setMode(mode: 'auto' | 'ask') {
        await this.settingService.setCampaignScoutMode(mode);
        return await this.list();
    }

    async accept(id: number) {
        const offer = await this.mustFind(id);
        if (![CampaignOfferStatusEnum.PROPOSED, CampaignOfferStatusEnum.FAILED, CampaignOfferStatusEnum.SKIPPED].includes(offer.status)) {
            throw new HttpException(`offer_wrong_status:${offer.status}`, HttpStatus.CONFLICT);
        }
        if (!offer.config) throw new HttpException('offer_no_config', HttpStatus.CONFLICT);
        await this.offerRepository.update(id, { status: CampaignOfferStatusEnum.JOINING, error: null });
        await this.mechQueueService.enqueue<JoinJob>(MECH_JOB.CAMPAIGN_JOIN, { offerId: id }, { jobId: `campaign-join-${id}-${Date.now()}`, attempts: 1 });
        return { queued: true };
    }

    async reject(id: number) {
        await this.mustFind(id);
        await this.offerRepository.update(id, { status: CampaignOfferStatusEnum.REJECTED });
        return { rejected: true };
    }

    // ---------------------------------------------------------------- DISCOVER (механика)

    private async discover() {
        const [found, joined, known] = await Promise.all([this.crBrowser.discoverCampaigns(), this.crBrowser.joinedCampaignIds(), this.knownIds()]);
        const joinedSet = new Set(joined);

        await this.refreshKnown(found);
        const fresh = found.filter((c) => !known.has(c.id) && (joinedSet.has(c.id) || this.worthLooking(c)));
        // Уже вступили, но Studio по ним не работает — показываем в любом случае
        const missingJoined = joined.filter((id) => !known.has(id) && !found.some((c) => c.id === id));
        // Уже вступленные — всегда; остальные — лучшие по ставке и бюджету
        const ranked = fresh
            .filter((c) => !joinedSet.has(c.id))
            .sort((a, b) => this.value(b) - this.value(a))
            .slice(0, OFFER_MAX_PER_SCAN);
        const ids = [...fresh.filter((c) => joinedSet.has(c.id)).map((c) => c.id), ...ranked.map((c) => c.id), ...missingJoined];
        if (!ids.length) {
            this.logger.log('campaign discover: nothing new');
            return { found: found.length, fresh: 0 };
        }

        const details = await this.crBrowser.campaignDetails(ids);
        const offerIds: number[] = [];
        for (const id of ids) {
            const detail = details.get(id);
            const summary = found.find((c) => c.id === id);
            if (!detail && !summary) continue;
            // summary — уже разобранная карточка Discover; из деталей добавляем бриф, правила, материалы
            const fromDetail = this.crBrowser.toCampaign({ ...detail, organizationName: detail?.organization?.name, platforms: [], payouts: [] }, detail);
            const campaign: CrCampaign = summary
                ? { ...summary, description: fromDetail.description || summary.description, guidelines: fromDetail.guidelines, rules: fromDetail.rules, requirement: fromDetail.requirement, references: fromDetail.references.length ? fromDetail.references : summary.references }
                : fromDetail;
            const brief = await this.briefText(campaign);
            const offer = await this.offerRepository.create({
                crCampaignId: id,
                name: campaign.name,
                organization: campaign.organization,
                status: CampaignOfferStatusEnum.NEW,
                data: { ...campaign, joined: joinedSet.has(id), brief: brief.text.slice(0, 6000), links: brief.links },
            });
            offerIds.push(offer.id);
        }
        if (offerIds.length) {
            await this.agentQueueService.enqueue<EvaluateJob>(AGENT_JOB.CAMPAIGN_SCOUT, { offerIds }, { jobId: `campaign-scout-${Date.now()}`, attempts: 2 });
        }
        return { found: found.length, fresh: offerIds.length };
    }

    /** Ставки и бюджет у уже найденных кампаний меняются (бюджет тратится) — обновляем из свежего Discover. */
    private async refreshKnown(found: CrCampaign[]) {
        for (const offer of await this.offerRepository.findByStatus([CampaignOfferStatusEnum.PROPOSED, CampaignOfferStatusEnum.FAILED, CampaignOfferStatusEnum.SKIPPED])) {
            const c = found.find((x) => x.id === offer.crCampaignId);
            if (!c) continue;
            await this.offerRepository.update(offer.id, {
                data: { ...offer.data, payouts: c.payouts, budgetCents: c.budgetCents, spentPercent: c.spentPercent, creators: c.creators, platforms: c.platforms, status: c.status },
            });
        }
    }

    /** Грубый отсев до агента: открыта, без заявки, наши площадки, CPM, бюджет есть, лицо в кадре не нужно. */
    private worthLooking(c: CrCampaign) {
        const left = c.budgetCents * (1 - c.spentPercent / 100);
        return (
            c.status === 'active' &&
            !c.requiresApplication &&
            c.payouts.some((p) => OUR_PLATFORMS.includes(p.platform)) &&
            left >= OFFER_MIN_BUDGET_LEFT_CENTS &&
            c.spentPercent < OFFER_MAX_SPENT_PERCENT
        );
    }

    private value(c: CrCampaign) {
        const rate = Math.max(0, ...c.payouts.filter((p) => OUR_PLATFORMS.includes(p.platform)).map((p) => p.rateCents));
        const left = c.budgetCents * (1 - c.spentPercent / 100);
        return rate * Math.log10(10 + left / 100);
    }

    private async knownIds() {
        const ids = await this.offerRepository.knownCrIds();
        for (const c of await this.campaignService.findAll()) if (c.crCampaignId) ids.add(c.crCampaignId);
        return ids;
    }

    /** Текст брифа: Google Doc из материалов (публичный экспорт) + все ссылки из него. */
    private async briefText(c: CrCampaign) {
        const parts = [c.description, c.guidelines || ''];
        const links = new Set<string>(c.references.map((r) => r.url));
        for (const ref of c.references) {
            const doc = /docs\.google\.com\/document\/d\/([\w-]+)/.exec(ref.url);
            if (!doc) continue;
            try {
                const text = await (await fetch(`https://docs.google.com/document/d/${doc[1]}/export?format=txt`)).text();
                if (!/<html/i.test(text.slice(0, 200))) {
                    parts.push(text);
                    for (const l of text.match(LINK_RE) || []) links.add(l);
                }
            } catch (error) {
                this.logger.warn(`brief ${ref.url}: ${error.message}`);
            }
        }
        return { text: parts.filter(Boolean).join('\n\n'), links: [...links] };
    }

    // ---------------------------------------------------------------- EVALUATE (агент)

    private async evaluate({ offerIds }: EvaluateJob, job: Job<EvaluateJob>) {
        const offers = (await this.offerRepository.findByIds(offerIds)).filter((o) => o.status === CampaignOfferStatusEnum.NEW);
        if (!offers.length) return { skipped: true };
        const list = offers.map((o) => this.describe(o)).join('\n\n---\n\n');

        const { output, agentRunId } = await this.agentRunnerService.run<Decision>({
            agent: AgentNameEnum.SCOUT,
            jobId: String(job.id),
            prompt: ['TASK campaigns. Evaluate these Content Rewards campaigns for HypeCuts (see "Campaigns" in your instructions).', '', list].join('\n'),
            model: AGENT_MODEL.CAMPAIGN_SCOUT,
            jsonSchema: OFFER_DECISION_SCHEMA,
            maxTurns: 4,
            entityType: 'campaign_offer',
            entityId: offers[0].id,
        });

        const auto = (await this.settingService.campaignScoutMode()) === 'auto';
        const proposed: CampaignOffer[] = [];
        for (const d of output.offers) {
            const offer = offers.find((o) => o.id === d.id);
            if (!offer) continue;
            const status = d.fit ? CampaignOfferStatusEnum.PROPOSED : CampaignOfferStatusEnum.SKIPPED;
            await this.offerRepository.update(offer.id, { status, fit: d.fit, kind: d.kind, score: Math.round(d.score), reason: d.reasonRu, config: d.config, agentRunId });
            if (!d.fit) continue;
            proposed.push(offer);
            if (auto && d.kind === 'footage' && d.score >= OFFER_AUTO_MIN_SCORE && d.config) {
                await this.offerRepository.update(offer.id, { status: CampaignOfferStatusEnum.JOINING });
                await this.mechQueueService.enqueue<JoinJob>(MECH_JOB.CAMPAIGN_JOIN, { offerId: offer.id }, { jobId: `campaign-join-${offer.id}-${Date.now()}`, attempts: 1 });
            }
        }
        // Оставшиеся без ответа агента — пусть посмотрит в следующий раз
        if (proposed.length) {
            const fresh = await this.offerRepository.findByIds(proposed.map((o) => o.id));
            await this.telegramService.notify(
                `📣 <b>Scout нашёл кампании</b>\n` +
                    fresh
                        .map((o) => `• <b>${escapeHtml(o.name)}</b> — ${escapeHtml(this.rates(o))}\n  ${escapeHtml(o.reason || '')}${o.status === CampaignOfferStatusEnum.JOINING ? '\n  ⏳ подключаю сам' : ''}`)
                        .join('\n') +
                    `\nСтраница «Кампании» → «Найденные».`,
                { silent: true },
            );
        }
        return { evaluated: output.offers.length, proposed: proposed.length };
    }

    private describe(o: CampaignOffer) {
        const d = o.data;
        return [
            `OFFER id=${o.id}${d.joined ? ' (we ALREADY JOINED this campaign on Content Rewards but Studio does not work on it yet)' : ''}`,
            `Name: ${o.name} | by ${o.organization || '?'} | categories: ${(d.categories || []).join(', ')}`,
            `Pay: ${this.rates(o)} | budget $${Math.round((d.budgetCents || 0) / 100)}, spent ${d.spentPercent ?? '?'}%, creators ${d.creators ?? '?'}`,
            `Requirements: ${JSON.stringify(d.requirement || {})}`,
            `Caption rules: ${JSON.stringify(d.rules?.caption || {})}`,
            `Brief:\n${String(d.brief || '').slice(0, 3500)}`,
            `Links: ${(d.links || []).join(' ')}`,
        ].join('\n');
    }

    private rates(o: CampaignOffer) {
        return (o.data.payouts || [])
            .filter((p) => OUR_PLATFORMS.includes(p.platform))
            .map((p) => `${p.platform} $${(p.rateCents / 100).toFixed(2)}/1K`)
            .join(', ');
    }

    // ---------------------------------------------------------------- JOIN (механика)

    private async join({ offerId }: JoinJob) {
        const offer = await this.offerRepository.findOne(offerId);
        if (!offer || offer.status !== CampaignOfferStatusEnum.JOINING || !offer.config) return { skipped: true };
        try {
            if (offer.kind !== 'footage') throw new Error('автоподключение умеет только кампании «монтаж из официального футажа»');

            // 1. Вступить
            if (!offer.data.joined) {
                const r = await this.crBrowser.joinCampaign(offer.crCampaignId);
                if (!r.joined) throw new Error(`не удалось вступить в кампанию — вступи вручную и нажми «Повторить». Страница: ${r.text.slice(0, 200)}`);
                await this.offerRepository.update(offer.id, { data: { ...offer.data, joined: true } });
            }

            // 2. Футаж
            const home = this.configService.get<string>('HYPECUTS_HOME');
            const slug = offer.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
            const dir = join('исходники', 'cr', slug);
            const { files, problems } = await this.footageService.download(offer.data.links || [], join(home, dir));
            if (!files.length) {
                throw new Error(
                    `Футаж не скачался автоматически. ${problems.join('; ') || 'В брифе нет ссылок MediaSilo / прямых файлов.'} Скачай видео в папку ${dir} и нажми «Повторить» — дальше Studio настроит сама.`,
                );
            }

            // 3. Кампания в Studio
            const c = offer.config;
            const platforms = c.platforms.filter((p) => (offer.data.payouts || []).some((x) => x.platform === p.toLowerCase()));
            const rates = Object.fromEntries(
                (offer.data.payouts || [])
                    .filter((p) => platforms.includes(p.platform.toUpperCase()))
                    .map((p) => [p.platform.toUpperCase(), { cpmCents: p.rateCents, minPayoutCents: p.minPayoutCents }]),
            );
            const campaign = await this.campaignService.create({
                title: c.title,
                crCampaign: offer.crCampaignId,
                active: true,
                platforms,
                rates,
                layout: 'single',
                sources: { files: files.map((f) => relative(home, f)) },
                game: c.game,
                header: c.header,
                tagline: c.tagline,
                cta: c.cta?.length === 2 ? [c.cta[0], c.cta[1]] : null,
                minSec: c.minSec,
                maxSec: c.maxSec,
                stock: 3,
                rules: c.rules,
                keywords: c.keywords,
                notes: `Подключено Scout ${new Date().toISOString().slice(0, 10)}. ${problems.length ? `Не скачано: ${problems.join('; ')}` : ''}`.trim(),
            });
            await this.offerRepository.update(offer.id, { status: CampaignOfferStatusEnum.ACTIVE, campaignKey: campaign.key, error: problems.join('; ') || null });
            await this.telegramService.notify(
                `✅ <b>Кампания подключена</b>: ${escapeHtml(campaign.title)}\n${escapeHtml(this.rates(offer))}\nФутаж: ${files.length} файл(ов). Первые клипы — утром (или «Сделать клип» на странице «Кампании»), дальше через модерацию.`,
                { silent: true },
            );
            return { campaignKey: campaign.key };
        } catch (error) {
            const message = String(error.message || error).slice(0, 1000);
            await this.offerRepository.update(offer.id, { status: CampaignOfferStatusEnum.FAILED, error: message });
            await this.telegramService.notify(`⚠️ <b>Не смог подключить кампанию</b> ${escapeHtml(offer.name)}\n${escapeHtml(message)}`);
            return { failed: message };
        }
    }

    private async mustFind(id: number) {
        const offer = await this.offerRepository.findOne(id);
        if (!offer) throw new HttpException('offer_not_found', HttpStatus.NOT_FOUND);
        return offer;
    }
}
