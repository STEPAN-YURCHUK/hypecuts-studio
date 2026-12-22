import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { getPublishingConfig } from 'src/config/publishing.config';
import { CLIP_EVENT } from 'src/shared/events/clip-events.constants';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { PostRepository } from '../../post/repositories/post.repository';
import { PostPlatformEnum } from '../../post/enums/post-platform.enum';
import { CrSubmitStatusEnum } from '../../post/enums/cr-submit-status.enum';
import { CreatePostData } from '../../post/types/create-post-data.type';
import { PublishingConfig } from '../../post/types/publishing-config.type';
import { buildCaption, buildYoutubeTitle } from '../../post/utils/post-content.util';
import { addDays, formatZoned, zonedDate, zonedToUtc } from '../../post/utils/zoned-time.util';

const PLATFORM_SHORT: Record<string, string> = { TIKTOK: 'TT', INSTAGRAM: 'IG', YOUTUBE: 'YT' };
import {
    POSTY_CHANNELS,
    PUBLISH_HORIZON_DAYS,
    PUBLISH_MIN_GAP_MS,
    PUBLISH_MIN_LEAD_MS,
    PUBLISH_SLOTS,
    PUBLISH_TIMEZONE,
    STREAMER_PLATFORMS,
} from '../../post/constants/publishing.constants';
import { PostyPublishService } from '../../posty/services/posty-publish.service';
import { pickSlots } from '../utils/pick-slots.util';
import { applyPlatformRules } from '../utils/apply-platform-rules.util';
import { CampaignService } from 'src/modules/campaign-manager/campaign/services/campaign.service';
import { PlaybookService } from 'src/modules/analytics-manager/playbook/services/playbook.service';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';
import { ClipModerationService } from 'src/modules/clip-manager/clip/services/clip-moderation.service';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { ClipLifecycleService } from '../../posty/services/clip-lifecycle.service';
import { PublishPlanDto } from '../dtos/publish-plan.dto';
import { CAMPAIGN_HOURS, PLAN_SLOT_POOL, STUCK_PLANNED_MS } from '../constants/planner.constants';

/**
 * Раскладывает одобренные клипы по слотам (5 в день, Киев). Один слот — один клип на все его
 * площадки. Срабатывает на одобрение и раз в 30 мин (подхватить вернувшиеся из сгоревших слотов).
 * В базе сразу появляются посты PLANNED, а заливку в Posty делает джоба PUBLISH_CLIP.
 */
@Injectable()
export class PublishPlannerService {
    private readonly logger = new Logger(PublishPlannerService.name);
    private readonly config: PublishingConfig;
    private running = false;

    constructor(
        private readonly configService: ConfigService,
        private readonly databaseService: DatabaseService,
        private readonly telegramService: TelegramService,
        private readonly clipService: ClipService,
        private readonly postRepository: PostRepository,
        private readonly postyPublishService: PostyPublishService,
        private readonly playbookService: PlaybookService,
        private readonly campaignService: CampaignService,
        private readonly clipModerationService: ClipModerationService,
        private readonly clipLifecycleService: ClipLifecycleService,
    ) {
        this.config = getPublishingConfig(configService);
    }

    /**
     * Страховка: посты PLANNED, которые давно не ушли в Posty (джоба потерялась), — снова в очередь.
     * Живая джоба дедуплицирует; если слот уже прошёл, джоба освободит клип и он встанет в новый слот.
     */
    private async rescueStuck() {
        const stuck = await this.postRepository.findStuckPlanned(STUCK_PLANNED_MS);
        const byClip = new Map<number, Date>();
        for (const post of stuck) if (!byClip.has(post.clipId)) byClip.set(post.clipId, post.scheduledAt);
        for (const [clipId, slot] of byClip) {
            this.logger.warn(`clip #${clipId}: posts PLANNED without Posty — re-enqueue publish`);
            await this.postyPublishService.enqueue(clipId, slot);
        }
    }

    @OnEvent(CLIP_EVENT.APPROVED)
    async onApproved() {
        await this.plan();
    }

    @Cron(CronExpression.EVERY_30_MINUTES, { name: CRON_TASK.PLANNER })
    async plan() {
        if (this.running) return;
        this.running = true;
        try {
            await this.rescueStuck();
            const queue = await this.clipService.findApprovedQueue();
            if (!queue.length) return;

            // Сначала клипы со временем, выбранным человеком; если оно уже прошло/занято — уходят в автослоты
            const clips: Clip[] = [];
            for (const clip of queue) {
                const at = clip.meta?.publishAt ? new Date(clip.meta.publishAt) : null;
                const problem = at ? await this.timeProblem(clip, at) : 'none';
                if (at && !problem && (await this.assign(clip, at))) continue;
                if (at) {
                    await this.clipService.patchMeta(clip.id, { publishAt: null });
                    const why = problem || 'правила площадок playbook не пускают ни одну площадку';
                    await this.telegramService.notify(`⚠️ Клип #${clip.id}: время ${formatZoned(at, PUBLISH_TIMEZONE)} не подходит (${why}) — ставлю в ближайший свободный слот`);
                }
                clips.push(clip);
            }
            if (!clips.length) return;

            // Автослоты: клип берёт первый свободный слот, где правила площадок оставляют хоть одну площадку
            const slots = await this.freeSlots(PLAN_SLOT_POOL);
            for (const clip of clips) {
                let placed = false;
                for (let i = 0; i < slots.length; i++) {
                    if (!(await this.assign(clip, slots[i]))) continue;
                    slots.splice(i, 1);
                    placed = true;
                    break;
                }
                if (!placed) {
                    await this.telegramService.notify(`⚠️ Нет подходящих слотов на ${PUBLISH_HORIZON_DAYS} дней вперёд (занято или лимиты площадок) — клип #${clip.id} ждёт`);
                    break;
                }
            }
        } catch (error) {
            this.logger.error(`plan failed: ${error.stack || error.message}`);
        } finally {
            this.running = false;
        }
    }

    /** Поставить клип в слот. false — не поставлен (правила площадок не пускают ни одну / клип уже не одобрен). */
    private async assign(clip: Clip, slot: Date): Promise<boolean> {
        const campaign = await this.campaignService.findByKey(clip.campaignKey);
        if (clip.campaignKey && !campaign) {
            this.logger.error(`clip #${clip.id}: unknown campaign ${clip.campaignKey}`);
            return false;
        }
        // Перемонтаж Guardian'а может идти только на одну площадку (где пост ограничили)
        const override = Array.isArray(clip.meta?.platforms) ? (clip.meta.platforms as PostPlatformEnum[]) : null;
        const wanted = override?.length ? override : campaign ? (campaign.platforms as PostPlatformEnum[]) : STREAMER_PLATFORMS;
        const { platforms: allowedNow, dropped } = await this.ruledPlatforms(clip, wanted, slot);
        if (!allowedNow.length) return false;
        const platforms = allowedNow as PostPlatformEnum[];

        const posts: CreatePostData[] = platforms.map((platform) => ({
            clipId: clip.id,
            platform,
            channelId: POSTY_CHANNELS[platform],
            scheduledAt: slot,
            idempotencyKey: randomUUID(),
            caption: buildCaption(clip, platform),
            crCampaignId: campaign?.crCampaignId || null,
            crSubmitStatus: campaign ? CrSubmitStatusEnum.PENDING : CrSubmitStatusEnum.NOT_REQUIRED,
            meta: platform === PostPlatformEnum.YOUTUBE ? { youtubeTitle: buildYoutubeTitle(clip) } : {},
        }));

        const assigned = await this.databaseService.withTransaction({}, async (trx) => {
            if (!(await this.clipService.markScheduled(clip.id, trx))) return false;
            await this.postRepository.createMany(posts, trx);
            return true;
        });
        if (!assigned) return false;
        if (clip.meta?.publishAt) await this.clipService.patchMeta(clip.id, { publishAt: null });

        await this.postyPublishService.enqueue(clip.id, slot);
        const skipped = dropped.map((d) => `${PLATFORM_SHORT[d.platform] || d.platform}: ${d.reason}`).join('; ');
        this.logger.log(`clip #${clip.id} → ${slot.toISOString()} (${platforms.join(', ')})${skipped ? ` — playbook: ${skipped}` : ''}`);
        await this.telegramService.notify(
            `📅 Клип #${clip.id} → ${formatZoned(slot, PUBLISH_TIMEZONE)} (${platforms.join(', ')})${skipped ? `\n📘 playbook: ${skipped}` : ''}${this.config.mode === 'draft' ? ' · <i>режим черновиков</i>' : ''}`,
            { silent: true },
        );
        return true;
    }

    /** Площадки клипа, которые правила playbook (`platform_rules`) пускают в этот слот. */
    private async ruledPlatforms(clip: Clip, wanted: string[], slot: Date) {
        const rules = await this.playbookService.platformRules();
        if (!Object.keys(rules).length) return { platforms: wanted, dropped: [] };
        const day = zonedDate(slot, PUBLISH_TIMEZONE);
        const from = zonedToUtc(day, '00:00', PUBLISH_TIMEZONE);
        const to = zonedToUtc(addDays(day, 1), '00:00', PUBLISH_TIMEZONE);
        const dayCount: Record<string, number> = {};
        for (const post of await this.postRepository.findPlatformTimes(from, new Date(to.getTime() - 1))) {
            if (post.clipId !== clip.id) dayCount[post.platform] = (dayCount[post.platform] || 0) + 1;
        }
        const slotTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: PUBLISH_TIMEZONE }).format(slot);
        return applyPlatformRules({ platforms: wanted, streamer: clip.streamer, isCampaign: Boolean(clip.campaignKey), slotTime, dayCount, rules });
    }

    // ---------------------------------------------------------------- выбор человеком

    /** Площадки, которые можно выбрать: кампания — только её площадки, стример — все три. */
    private async allowedPlatforms(clip: Clip) {
        const campaign = clip.campaignKey ? await this.campaignService.findByKey(clip.campaignKey) : null;
        return { campaign, allowed: campaign ? (campaign.platforms as PostPlatformEnum[]) : STREAMER_PLATFORMS };
    }

    async options(clipId: number) {
        const clip = await this.clipService.findOneRaw(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        const { campaign, allowed } = await this.allowedPlatforms(clip);
        const own = (await this.postRepository.findByClip(clip.id)).filter((p) => p.status !== 'CANCELLED');
        const current = own.length ? { platforms: [...new Set(own.map((p) => p.platform))], scheduledAt: own[0].scheduledAt } : null;

        // Предложение: после клипов, уже ждущих в очереди одобренных, — следующий свободный слот
        const waiting = (await this.clipService.findApprovedQueue()).filter((c) => c.id !== clip.id && !c.meta?.publishAt).length;
        const slots = await this.freeSlots(waiting + 1, own.map((p) => p.scheduledAt.getTime()));
        const from = new Date();
        const busy = (await this.postRepository.findTakenTimes(from, new Date(from.getTime() + PUBLISH_HORIZON_DAYS * 86_400_000)))
            .filter((t) => !own.some((p) => p.scheduledAt.getTime() === t))
            .map((t) => new Date(t).toISOString());
        const suggested = slots[waiting] || null;
        const baseDefaults: string[] = current?.platforms || (Array.isArray(clip.meta?.platforms) && clip.meta.platforms.length ? clip.meta.platforms : allowed);
        // Правила площадок playbook на предложенное время: что отпадёт и почему (планировщик всё равно применит их при постановке)
        const ruled = suggested ? await this.ruledPlatforms(clip, allowed, suggested) : { platforms: allowed, dropped: [] };
        return {
            allowed,
            defaults: current ? baseDefaults : baseDefaults.filter((p) => !ruled.dropped.some((d) => d.platform === p)),
            playbookDrops: ruled.dropped,
            suggestedAt: suggested?.toISOString() || null,
            current,
            busy,
            campaign: campaign ? { name: campaign.title || campaign.key, hours: CAMPAIGN_HOURS } : null,
            timeZone: PUBLISH_TIMEZONE,
            minGapMin: PUBLISH_MIN_GAP_MS / 60_000,
            minLeadMin: PUBLISH_MIN_LEAD_MS / 60_000,
        };
    }

    async approveWithPlan(clipId: number, dto: PublishPlanDto) {
        const clip = await this.clipService.findOneRaw(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        const plan = await this.validatePlan(clip, dto);
        await this.clipService.patchMeta(clip.id, plan);
        return await this.clipModerationService.approve(clip.id);
    }

    async reschedule(clipId: number, dto: PublishPlanDto) {
        const clip = await this.clipService.findOneRaw(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        if (![ClipStatusEnum.APPROVED, ClipStatusEnum.SCHEDULED].includes(clip.status)) {
            throw new HttpException(`clip_wrong_status:${clip.status}`, HttpStatus.CONFLICT);
        }
        const plan = await this.validatePlan(clip, dto);
        await this.clipService.patchMeta(clip.id, plan);
        if (clip.status === ClipStatusEnum.APPROVED) {
            await this.plan();
            return { done: true };
        }
        // Посты в Posty снимаются, клип возвращается в «одобрен» — планировщик поставит его по новому плану
        return await this.clipLifecycleService.reschedule(clip.id);
    }

    private async validatePlan(clip: Clip, dto: PublishPlanDto) {
        const { allowed } = await this.allowedPlatforms(clip);
        const platforms = [...new Set(dto.platforms)];
        const extra = platforms.filter((p) => !allowed.includes(p));
        if (extra.length) throw new HttpException(`platform_not_allowed:${extra.join(',')}`, HttpStatus.BAD_REQUEST);
        let publishAt: string | null = null;
        if (dto.scheduledAt) {
            const at = new Date(dto.scheduledAt);
            const problem = await this.timeProblem(clip, at);
            if (problem) throw new HttpException(`publish_time_${problem}`, HttpStatus.CONFLICT);
            publishAt = at.toISOString();
        }
        return { platforms, publishAt };
    }

    /** Почему время не подходит (null — подходит): рано, ночь для кампании, рядом другой пост. */
    private async timeProblem(clip: Clip, at: Date): Promise<string | null> {
        if (Number.isNaN(at.getTime())) return 'invalid';
        if (at.getTime() < Date.now() + PUBLISH_MIN_LEAD_MS) return 'too_soon';
        if (at.getTime() > Date.now() + (PUBLISH_HORIZON_DAYS + 1) * 86_400_000) return 'too_far';
        if (clip.campaignKey) {
            const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: PUBLISH_TIMEZONE }).format(at));
            if (hour < CAMPAIGN_HOURS.from || hour >= CAMPAIGN_HOURS.to) return 'night';
        }
        const own = (await this.postRepository.findByClip(clip.id)).map((p) => p.scheduledAt.getTime());
        const taken = (await this.postRepository.findTakenTimes(new Date(at.getTime() - PUBLISH_MIN_GAP_MS + 1), new Date(at.getTime() + PUBLISH_MIN_GAP_MS - 1)))
            .filter((t) => !own.includes(t));
        return taken.length ? 'busy' : null;
    }

    /** Ближайшие `count` свободных слотов не раньше now+lead и PUBLISH_NOT_BEFORE. */
    private async freeSlots(count: number, ignore: number[] = []): Promise<Date[]> {
        const earliest = new Date(Math.max(Date.now() + PUBLISH_MIN_LEAD_MS, this.config.notBefore.getTime()));
        const firstDay = zonedDate(earliest, PUBLISH_TIMEZONE);
        const lastDay = addDays(firstDay, PUBLISH_HORIZON_DAYS);
        const horizonEnd = zonedToUtc(lastDay, '23:59', PUBLISH_TIMEZONE);
        const taken = (await this.postRepository.findTakenTimes(new Date(earliest.getTime() - PUBLISH_MIN_GAP_MS), new Date(horizonEnd.getTime() + PUBLISH_MIN_GAP_MS))).filter(
            (t) => !ignore.includes(t),
        );

        // Слоты из playbook (одобренная идея Analyst), иначе — стандартные 5
        const slots = (await this.playbookService.publishSlots()) || PUBLISH_SLOTS;
        return pickSlots({ earliest, horizonDays: PUBLISH_HORIZON_DAYS, slots, taken, gapMs: PUBLISH_MIN_GAP_MS, count, timeZone: PUBLISH_TIMEZONE });
    }
}
