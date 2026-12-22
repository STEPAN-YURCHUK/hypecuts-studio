import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { ContentRewardsBrowserService } from 'src/infrastructure/content-rewards-browser/services/content-rewards-browser.service';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentRunRepository } from 'src/modules/agent-manager/agent-run/repositories/agent-run.repository';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { ClipRepository } from 'src/modules/clip-manager/clip/repositories/clip.repository';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { PostRepository } from 'src/modules/publishing-manager/post/repositories/post.repository';
import { PostStatusEnum } from 'src/modules/publishing-manager/post/enums/post-status.enum';
import { CampaignService } from 'src/modules/campaign-manager/campaign/services/campaign.service';
import { AnalyticsService } from 'src/modules/analytics-manager/stat/services/analytics.service';
import { ScoutService } from 'src/modules/source-manager/scout/services/scout.service';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { IncidentRepository } from '../../incident/repositories/incident.repository';
import { Incident } from '../../incident/models/incident.model';
import { IncidentKindEnum } from '../../incident/enums/incident-kind.enum';
import { IncidentStatusEnum } from '../../incident/enums/incident-status.enum';
import { IIncidentAttrs } from '../../incident/interfaces/incident.interface';
import { GuardianDecision } from '../types/guardian-decision.type';
import {
    GUARDIAN_DECISION_SCHEMA,
    GUARDIAN_MIN_CONFIDENCE,
    LOW_STOCK_THRESHOLD,
    RATE_LIMIT_PAUSE_AT,
    STUCK_AFTER_MIN,
    APPEAL_STEPS,
    APPEAL_WITHOUT_TEXT,
    TIKTOK_RESTRICTED_AFTER_H,
    ZERO_VIEWS_MAX,
    ZERO_VIEWS_MAX_AGE_H,
    ZERO_VIEWS_MIN_AGE_H,
    ZERO_VIEWS_PEER_MIN,
} from '../constants/guardian.constants';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const H = 3600_000;

/** Какой шаг перезапускать для застрявшего клипа — по стадии Editor. */
const STAGE_RETRY: Record<string, { queue: 'mech' | 'agent'; job: string }> = {
    queued: { queue: 'mech', job: MECH_JOB.EDITOR_PREPARE },
    analysing: { queue: 'mech', job: MECH_JOB.EDITOR_PREPARE },
    deciding: { queue: 'agent', job: AGENT_JOB.EDITOR_DECIDE },
    rendering: { queue: 'mech', job: MECH_JOB.RENDER_CLIP },
    checking: { queue: 'agent', job: AGENT_JOB.EDITOR_CHECK },
    redoing: { queue: 'agent', job: AGENT_JOB.EDITOR_REDO },
};

/**
 * Guardian: каждые 15 минут проверяет систему кодом (бесплатно), заводит инциденты и чинит.
 * Однозначное чинит сам по правилам; неоднозначное (0 просмотров) отдаёт агенту, и действие
 * выполняется только при уверенности ≥ 0.7 — иначе пишет человеку.
 *
 * Жёсткие рамки: каждое авто-действие — один раз на объект (dedupe_key); опубликованное не удаляет
 * и не перезаливает; перемонтаж идёт через модерацию (CLAUDE.md: публикация — только после «ок»).
 */
@Injectable()
export class GuardianService implements OnModuleInit {
    private readonly logger = new Logger(GuardianService.name);

    constructor(
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly agentRunRepository: AgentRunRepository,
        private readonly databaseService: DatabaseService,
        private readonly telegramService: TelegramService,
        private readonly contentRewardsBrowserService: ContentRewardsBrowserService,
        private readonly clipService: ClipService,
        private readonly clipRepository: ClipRepository,
        private readonly postRepository: PostRepository,
        private readonly analyticsService: AnalyticsService,
        private readonly scoutService: ScoutService,
        private readonly settingService: SettingService,
        private readonly incidentRepository: IncidentRepository,
        private readonly campaignService: CampaignService,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.GUARDIAN_SCAN, () => this.scan());
        this.agentJobRegistryService.register(AGENT_JOB.GUARDIAN_DECIDE, (data: { incidentId: number }, job) => this.decide(data.incidentId, job));
    }

    @Cron('*/15 * * * *', { name: CRON_TASK.GUARDIAN })
    async onSchedule() {
        await this.enqueueScan(false);
    }

    /** Крон — один раз на 15-минутку; ручной запуск — всегда новый (иначе Bull молча отбросит повтор id). */
    async enqueueScan(manual = true) {
        const jobId = manual ? `guardian-scan-manual-${Date.now()}` : `guardian-scan-${Math.floor(Date.now() / (15 * 60_000))}`;
        const job = await this.mechQueueService.enqueue(MECH_JOB.GUARDIAN_SCAN, {}, { jobId, attempts: 1, priority: 1 });
        return { jobId: job.id };
    }

    /** «Разобрать заново»: инцидент «нули» снова к агенту (например, после правки правил Guardian). */
    /**
     * «Разобрать заново» — и для ожидающих (WAITING), не дожидаясь перепроверки.
     * `restricted` — человек видит в приложении плашку ограничения: это факт, ждать больше нечего.
     */
    async redecide(incidentId: number, restricted?: string) {
        const incident = await this.incidentRepository.findOne(incidentId);
        if (!incident) throw new HttpException('incident_not_found', HttpStatus.NOT_FOUND);
        if (incident.kind !== IncidentKindEnum.ZERO_VIEWS || ![IncidentStatusEnum.ESCALATED, IncidentStatusEnum.WAITING].includes(incident.status)) {
            throw new HttpException('incident_not_redecidable', HttpStatus.CONFLICT);
        }
        await this.incidentRepository.update(incident.id, {
            status: IncidentStatusEnum.OPEN,
            actionResult: null,
            ...(restricted ? { details: { ...incident.details, humanConfirmed: restricted } } : {}),
        });
        await this.agentQueueService.enqueue(AGENT_JOB.GUARDIAN_DECIDE, { incidentId }, { jobId: `guardian-decide-${incidentId}-re${Date.now()}`, attempts: 2, priority: 1 });
        return { queued: true };
    }

    @Cron('0 9 * * *', { name: CRON_TASK.GUARDIAN_SESSIONS, timeZone: 'Europe/Kiev' })
    async dailySessionCheck() {
        try {
            const probe = (await this.campaignService.findActive()).find((c) => c.crCampaignId);
            if (probe && !(await this.contentRewardsBrowserService.isSignedIn(probe.crCampaignId))) {
                await this.open({
                    kind: IncidentKindEnum.CR_SESSION,
                    dedupeKey: `cr_session:${new Date().toISOString().slice(0, 10)}`,
                    severity: 'critical',
                    summary: 'Content Rewards разлогинил — сабмиты кампаний не пройдут',
                    details: { fix: 'cd ~/Desktop/hypecuts/studio/back && npm run browser:login' },
                }, (i) => this.escalate(i, 'Нужен вход: <code>npm run browser:login</code> в studio/back.'));
            }
        } catch (error) {
            this.logger.warn(`cr session check failed: ${error.message}`);
        }
        try {
            if (!(await this.contentRewardsBrowserService.instagramLoggedIn())) {
                await this.open({
                    kind: IncidentKindEnum.CR_SESSION,
                    dedupeKey: `ig_session:${new Date().toISOString().slice(0, 10)}`,
                    severity: 'warning',
                    summary: 'Instagram разлогинил — просмотры Reels не собираются',
                    details: { fix: 'cd ~/Desktop/hypecuts/studio/back && npm run browser:login -- instagram' },
                }, (i) => this.escalate(i, 'Нужен вход: <code>npm run browser:login -- instagram</code> в studio/back.'));
            }
        } catch (error) {
            this.logger.warn(`instagram session check failed: ${error.message}`);
        }
    }

    // ================================================================ SCAN

    private async scan() {
        const auto = (await this.settingService.guardianMode()) === 'auto';
        const checks: [string, () => Promise<void>][] = [
            ['zero_views', () => this.checkZeroViews()],
            ['post_failed', () => this.checkPostFailed(auto)],
            ['cr_problem', () => this.checkCrProblems()],
            ['stuck', () => this.checkStuckClips(auto)],
            ['agents', () => this.checkAgentFailures()],
            ['stock', () => this.checkStock(auto)],
            ['rate', () => this.checkRateLimit(auto)],
            ['waiting', () => this.recheckWaiting()],
            ['queues', () => this.checkQueues()],
        ];
        for (const [name, check] of checks) {
            try {
                await check();
            } catch (error) {
                this.logger.error(`check ${name} failed: ${error.stack || error.message}`);
            }
        }
        return { ok: true };
    }

    /** Пост с 0 просмотров через 3–72 ч, когда соседи на площадке набирают — подозрение на ограничение показа. */
    private async checkZeroViews() {
        const rows = await this.analyticsService.rows(7);
        const now = Date.now();
        for (const row of rows) {
            // Instagram — с 12.11 просмотры видны под входом в профиле Studio
            if (row.views == null || row.views > ZERO_VIEWS_MAX || !['TIKTOK', 'YOUTUBE', 'INSTAGRAM'].includes(row.platform)) continue;
            const ageH = (now - new Date(row.postedAt).getTime()) / H;
            if (ageH < ZERO_VIEWS_MIN_AGE_H || ageH > ZERO_VIEWS_MAX_AGE_H) continue;
            // Снимок должен быть сделан уже после 3 ч жизни поста
            if (!row.capturedAt || (new Date(row.capturedAt).getTime() - new Date(row.postedAt).getTime()) / H < ZERO_VIEWS_MIN_AGE_H) continue;
            const peers = rows.filter((r) => r.platform === row.platform && r.postId !== row.postId && (r.views ?? 0) >= ZERO_VIEWS_PEER_MIN);
            if (!peers.length) continue;

            const clip = await this.clipRepository.findOne(row.clipId);
            const incident = await this.incidentRepository.createIfNew({
                kind: IncidentKindEnum.ZERO_VIEWS,
                dedupeKey: `zero_views:post:${row.postId}`,
                entityType: 'post',
                entityId: row.postId,
                severity: row.campaignKey ? 'critical' : 'warning',
                summary: `${row.platform} пост клипа #${row.clipId} — ${row.views} просмотров за ${Math.round(ageH)} ч`,
                details: {
                    clipId: row.clipId,
                    platform: row.platform,
                    url: row.url,
                    ageH: Math.round(ageH),
                    likes: row.likes,
                    campaignKey: row.campaignKey,
                    streamer: row.streamer,
                    hooks: [row.hook1, row.hook2].filter(Boolean).join(' / '),
                    lengthSec: row.lengthSec,
                    hasSource: Boolean(clip?.sourceId && clip?.meta?.candidate),
                    peerMedianViews: this.median(peers.map((p) => p.views ?? 0)),
                    neighbours: rows
                        .filter((r) => r.platform === row.platform && Math.abs(new Date(r.postedAt).getTime() - new Date(row.postedAt).getTime()) < 2 * H && r.postId !== row.postId)
                        .map((r) => ({ clipId: r.clipId, minutesApart: Math.round((new Date(r.postedAt).getTime() - new Date(row.postedAt).getTime()) / 60000) })),
                },
            });
            if (incident) {
                await this.agentQueueService.enqueue(AGENT_JOB.GUARDIAN_DECIDE, { incidentId: incident.id }, { jobId: `guardian-decide-${incident.id}`, attempts: 2, priority: 1 });
            }
        }
    }

    /** Posty не опубликовал: если у клипа ничего не вышло — переставляем на новый слот (1 раз). */
    private async checkPostFailed(auto: boolean) {
        const failed = await this.postRepository.findFailedSince(new Date(Date.now() - 48 * H));
        const byClip = new Map<number, typeof failed>();
        for (const post of failed) byClip.set(post.clipId, [...(byClip.get(post.clipId) || []), post]);

        for (const [clipId, posts] of byClip) {
            await this.open(
                {
                    kind: IncidentKindEnum.POST_FAILED,
                    dedupeKey: `post_failed:clip:${clipId}`,
                    entityType: 'clip',
                    entityId: clipId,
                    severity: 'warning',
                    summary: `Клип #${clipId}: Posty не опубликовал ${posts.map((p) => p.platform).join(', ')}`,
                    details: { errors: posts.map((p) => ({ platform: p.platform, error: p.lastError })) },
                },
                async (incident) => {
                    const all = await this.postRepository.findByClip(clipId);
                    const anyPublished = all.some((p) => [PostStatusEnum.POSTED, PostStatusEnum.SCHEDULED].includes(p.status));
                    if (!auto || anyPublished) {
                        return await this.escalate(
                            incident,
                            anyPublished
                                ? 'Часть площадок уже вышла/в Posty — сам не переставляю, чтобы не задвоить.'
                                : 'Режим «только уведомлять».',
                        );
                    }
                    await this.databaseService.withTransaction({}, async (trx) => {
                        await this.postRepository.cancelUnpublished(clipId, trx);
                        await this.clipService.returnToApproved(clipId, trx);
                    });
                    // Планировщик заберёт APPROVED на ближайшем проходе (раз в 30 мин) — даём ему сигнал сразу
                    await this.fixed(incident, 'reschedule', { note: 'клип возвращён в очередь, получит новый слот' }, `Клип #${clipId} не вышел в Posty — переставил на следующий слот.`);
                },
            );
        }
    }

    /** Сабмит в Content Rewards пропущен/упал — исправить нельзя (окно 30 мин), только сообщить. */
    private async checkCrProblems() {
        const posts = await this.postRepository.findCrProblemsSince(new Date(Date.now() - 48 * H));
        for (const post of posts) {
            await this.open(
                {
                    kind: IncidentKindEnum.CR_PROBLEM,
                    dedupeKey: `cr_problem:post:${post.id}`,
                    entityType: 'post',
                    entityId: post.id,
                    severity: 'critical',
                    summary: `Сабмит в Content Rewards ${post.crSubmitStatus === 'MISSED' ? 'пропущен' : 'не удался'}: пост #${post.id} (${post.platform})`,
                    details: { url: post.url, error: post.lastError },
                },
                // Окно 30 мин закрыто — чинить нечем, но без сообщения ты не узнаешь
                (incident) => this.escalate(incident, `${escapeHtml(post.url || '')}\nПроверь вручную в Content Rewards.`),
            );
        }
    }

    /** Клип без движения > 90 мин в работе — перезапуск текущего шага (1 раз на ревизию и стадию). */
    private async checkStuckClips(auto: boolean) {
        const stuck = await this.clipRepository.findStuck(
            [ClipStatusEnum.FOUND, ClipStatusEnum.RENDERED, ClipStatusEnum.REJECTED],
            new Date(Date.now() - STUCK_AFTER_MIN * 60_000),
        );
        if (!stuck.length) return;
        const pending = [...(await this.agentQueueService.pending()), ...(await this.mechQueuePending())];

        for (const clip of stuck) {
            const stage = clip.meta?.editorStage || (clip.status === ClipStatusEnum.FOUND ? 'rendering' : 'checking');
            // Джоба этого клипа ещё стоит в очереди — не завис, просто ждёт
            if (pending.some((j) => j.id.includes(`-${clip.id}-`) || j.id.endsWith(`-${clip.id}`))) continue;
            const retry = STAGE_RETRY[stage];
            if (!retry) continue;

            await this.open(
                {
                    kind: IncidentKindEnum.STUCK_CLIP,
                    dedupeKey: `stuck:clip:${clip.id}:r${clip.revision}:${stage}`,
                    entityType: 'clip',
                    entityId: clip.id,
                    severity: 'warning',
                    summary: `Клип #${clip.id} завис на стадии «${stage}» больше ${STUCK_AFTER_MIN} мин`,
                    details: { stage, status: clip.status, revision: clip.revision },
                },
                async (incident) => {
                    if (!auto) return await this.escalate(incident, 'Режим «только уведомлять».');
                    const data = { clipId: clip.id, revision: clip.revision };
                    const jobId = `guardian-retry-${clip.id}-r${clip.revision}-${stage}`;
                    if (retry.queue === 'mech') await this.mechQueueService.enqueue(retry.job, data, { jobId });
                    else await this.agentQueueService.enqueue(retry.job, data, { jobId, priority: 1 });
                    await this.fixed(incident, 'retry_step', { job: retry.job }, `Клип #${clip.id} завис на «${stage}» — перезапустил шаг.`);
                },
            );
        }
    }

    /** Агент падает 3 раза подряд — чинить вслепую нельзя, сообщаем с последней ошибкой. */
    private async checkAgentFailures() {
        for (const agent of [AgentNameEnum.SCOUT, AgentNameEnum.EDITOR, AgentNameEnum.PUBLISHER, AgentNameEnum.ANALYST]) {
            const runs = await this.agentRunRepository.lastRuns(agent, 3);
            if (runs.length < 3 || runs.some((r) => r.status === 'SUCCEEDED')) continue;
            if (Date.now() - runs[0].startedAt.getTime() > 6 * H) continue;
            const error = runs[0].error || '';
            const hint = /session expired|browser:login/i.test(error)
                ? 'Похоже, разлогинил Content Rewards: <code>npm run browser:login</code>.'
                : /posty|mcp|authenticat|oauth/i.test(error)
                  ? 'Похоже, слетела авторизация Posty — см. studio/back/mcp/README.md.'
                  : /rate|limit|overloaded|usage/i.test(error)
                    ? 'Похоже на лимит подписки — дождись сброса окна.'
                    : 'Смотри журнал на странице «Агенты».';
            await this.open(
                {
                    kind: IncidentKindEnum.AGENT_FAILING,
                    dedupeKey: `agent_failing:${agent}:${runs[0].id}`,
                    entityType: 'agent_run',
                    entityId: runs[0].id,
                    severity: 'critical',
                    summary: `${agent} упал 3 раза подряд`,
                    details: { runs: runs.map((r) => ({ id: r.id, status: r.status, error: (r.error || '').slice(0, 300) })) },
                },
                (incident) => this.escalate(incident, `${hint}\n<code>${escapeHtml(error.slice(0, 300))}</code>`),
            );
        }
    }

    /** Запас < 5 и Scout давно не запускался — внеочередной Scout. */
    private async checkStock(auto: boolean) {
        const stock = await this.clipService.stockCount();
        if (stock >= LOW_STOCK_THRESHOLD) return;
        const lastScout = await this.scoutService.lastRunAt();
        if (lastScout && Date.now() - lastScout.getTime() < 2 * H) return;
        if (await this.settingService.agentsPaused()) return;

        await this.open(
            {
                kind: IncidentKindEnum.LOW_STOCK,
                dedupeKey: `low_stock:${new Date().toISOString().slice(0, 13)}`,
                severity: 'info',
                summary: `Запас клипов ${stock} < ${LOW_STOCK_THRESHOLD}`,
                details: { stock },
            },
            async (incident) => {
                if (!auto) return await this.escalate(incident, 'Режим «только уведомлять».');
                const run = await this.scoutService.start({ idea: 'Запас клипов почти кончился — нужны надёжные моменты.' }, 'manual');
                await this.fixed(incident, 'run_scout', { scoutRunId: run.id }, `Запас клипов ${stock} — запустил Scout #${run.id} вне расписания.`);
            },
        );
    }

    /** Подписка почти исчерпана — пауза Scout и Analyst до сброса окна (Publisher и сабмиты не трогаем). */
    private async checkRateLimit(auto: boolean) {
        const latest = await this.agentRunRepository.latestRateLimit();
        const five = latest?.rateLimit?.fiveHour;
        if (!five || five.utilization < RATE_LIMIT_PAUSE_AT || !five.resetsAt) return;
        if (new Date(five.resetsAt).getTime() < Date.now()) return;

        await this.open(
            {
                kind: IncidentKindEnum.RATE_LIMIT,
                dedupeKey: `rate_limit:${five.resetsAt}`,
                severity: 'warning',
                summary: `Подписка Claude загружена на ${Math.round(five.utilization * 100)}% (окно 5 ч)`,
                details: { utilization: five.utilization, resetsAt: five.resetsAt },
            },
            async (incident) => {
                if (!auto) return await this.escalate(incident, 'Режим «только уведомлять».');
                await this.settingService.pauseAgents(new Date(five.resetsAt), 'лимит подписки');
                await this.fixed(
                    incident,
                    'pause_agents',
                    { until: five.resetsAt },
                    `Подписка на ${Math.round(five.utilization * 100)}% — поставил Scout и Analyst на паузу до сброса. Публикации и сабмиты идут.`,
                );
            },
        );
    }

    /**
     * Очередь зависла: джоба выполняется дольше 25 мин (у claude таймаут 15, у рендера 10),
     * или задачи ждут больше 30 мин, а ничего не выполняется. Чинить вслепую нельзя — сообщаем.
     */
    private async checkQueues() {
        const now = Date.now();
        for (const [name, jobs] of [
            ['agent', await this.agentQueueService.pending()],
            ['mech', await this.mechQueueService.pending()],
        ] as const) {
            const active = jobs.filter((j) => j.state === 'active');
            const longRunning = active.find((j) => j.processedOn && now - j.processedOn.getTime() > 25 * 60_000);
            const stale = !active.length && jobs.filter((j) => j.state === 'waiting' && now - j.runAt.getTime() > 30 * 60_000);
            const problem = longRunning
                ? `джоба ${longRunning.name} выполняется ${Math.round((now - longRunning.processedOn.getTime()) / 60_000)} мин`
                : stale && stale.length
                  ? `${stale.length} задач ждут > 30 мин, а ничего не выполняется`
                  : null;
            if (!problem) continue;
            await this.open(
                {
                    kind: IncidentKindEnum.AGENT_FAILING,
                    dedupeKey: `queue_stuck:${name}:${new Date().toISOString().slice(0, 13)}`,
                    severity: 'critical',
                    summary: `Очередь ${name} зависла: ${problem}`,
                    details: { queue: name, jobs: jobs.slice(0, 10).map((j) => ({ id: j.id, name: j.name, state: j.state })) },
                },
                (i) => this.escalate(i, 'Попробуй <code>studio/bin/studio.sh restart back</code> — незавершённые задачи вернутся в очередь сами.'),
            );
        }
    }

    /** WAITING-инциденты: проблема ушла сама — закрываем; срок ожидания вышел — снова к агенту. */
    private async recheckWaiting() {
        const waiting = await this.incidentRepository.findByStatuses([IncidentStatusEnum.WAITING]);
        if (!waiting.length) return;
        const rows = await this.analyticsService.rows(7);
        for (const incident of waiting) {
            if (incident.kind !== IncidentKindEnum.ZERO_VIEWS) continue;
            const row = rows.find((r) => r.postId === incident.entityId);
            if (row && (row.views ?? 0) > 0) {
                await this.incidentRepository.update(incident.id, { status: IncidentStatusEnum.RESOLVED, resolvedAt: new Date() });
                await this.telegramService.notify(`🛡 Пост клипа #${row.clipId} (${row.platform}) ожил: ${row.views} просмотров — проблема ушла сама.`, { silent: true });
                continue;
            }
            const recheckAt = incident.details?.recheckAt ? new Date(incident.details.recheckAt).getTime() : 0;
            const rounds = incident.details?.waitRounds || 0;
            if (Date.now() < recheckAt) continue;
            if (rounds >= 2) {
                await this.escalate(incident, 'Ждал дважды — просмотров так и нет. Проверь плашку в приложении TikTok.');
                continue;
            }
            await this.incidentRepository.update(incident.id, { status: IncidentStatusEnum.OPEN });
            await this.agentQueueService.enqueue(AGENT_JOB.GUARDIAN_DECIDE, { incidentId: incident.id }, { jobId: `guardian-decide-${incident.id}-w${rounds}`, attempts: 2 });
        }
    }

    // ================================================================ DECIDE (агент)

    private async decide(incidentId: number, job: Job) {
        const incident = await this.incidentRepository.findOne(incidentId);
        if (!incident || incident.status !== IncidentStatusEnum.OPEN) return { skipped: true };

        const { output, agentRunId } = await this.agentRunnerService.run<GuardianDecision>({
            agent: AgentNameEnum.GUARDIAN,
            jobId: String(job.id),
            prompt: [
                'TASK diagnose.',
                `Incident: ${incident.summary}`,
                `Facts: ${JSON.stringify(incident.details)}`,
                incident.details?.waitRounds ? `Already waited ${incident.details.waitRounds} time(s) without any views.` : '',
                // Факты сняты при создании инцидента — сколько посту сейчас
                `Now the post is ~${Math.round((incident.details?.ageH || 0) + (Date.now() - incident.createdAt.getTime()) / H)} h old.`,
                incident.details?.humanConfirmed
                    ? `CONFIRMED BY THE HUMAN in the app: "${incident.details.humanConfirmed}". This is a fact, not a guess — do NOT choose wait; confidence about the cause is high.`
                    : '',
            ]
                .filter(Boolean)
                .join('\n'),
            model: AGENT_MODEL.GUARDIAN,
            jsonSchema: GUARDIAN_DECISION_SCHEMA,
            maxTurns: 3,
            entityType: 'incident',
            entityId: incident.id,
        });

        await this.incidentRepository.update(incident.id, { diagnosis: output.diagnosis, confidence: output.confidence, agentRunId });
        const auto = (await this.settingService.guardianMode()) === 'auto';
        const sure = output.confidence >= GUARDIAN_MIN_CONFIDENCE;

        // Апелляция — только для клипов кампаний: у клипов стримеров нет прав на контент,
        // заявление «это моё» было бы ложным
        const campaign = Boolean(incident.details?.campaignKey);
        if (!campaign) output.appealText = null;
        if (output.action === 'notify_appeal' && !campaign) output.action = 'accept';

        // TikTok молчит о блокировке вне приложения, но 0 просмотров после 6 ч здесь всегда было ограничением
        const ageNow = (incident.details?.ageH || 0) + (Date.now() - incident.createdAt.getTime()) / H;
        if (incident.details?.platform === 'TIKTOK' && ageNow >= TIKTOK_RESTRICTED_AFTER_H && output.action === 'wait') {
            output.action = campaign ? 'notify_appeal' : 'accept';
            output.confidence = Math.max(output.confidence, 0.8);
            output.messageRu += ` Пост уже ~${Math.round(ageNow)} ч с нулём просмотров — на этом аккаунте это всегда было ограничение TikTok, ждать не буду.`;
        }

        if (output.action === 'ask_human' || !sure || !auto) {
            const appeal = campaign && (output.action === 'notify_appeal' || Boolean(output.appealText));
            if (appeal) await this.saveAppeal(incident, output.appealText);
            return await this.escalate(
                incident,
                `${escapeHtml(output.messageRu)}${!sure ? `\n<i>Не уверен (${Math.round(output.confidence * 100)}%) — решать тебе.</i>` : ''}${appeal ? this.appealHtml(incident, output.appealText) : ''}`,
                output.action,
            );
        }

        if (output.action === 'accept') {
            await this.incidentRepository.update(incident.id, { status: IncidentStatusEnum.RESOLVED, action: 'accept', resolvedAt: new Date() });
            await this.telegramService.notify(`🛡 <b>Разобрал: ${escapeHtml(incident.summary)}</b>\n${escapeHtml(output.messageRu)}\n<i>Сделать тут нечего — закрыл.</i>`, { silent: true });
            return { accepted: true };
        }

        if (output.action === 'wait') {
            const rounds = (incident.details?.waitRounds || 0) + 1;
            await this.incidentRepository.update(incident.id, {
                status: IncidentStatusEnum.WAITING,
                action: 'wait',
                details: { ...incident.details, waitRounds: rounds, recheckAt: new Date(Date.now() + 6 * H).toISOString() },
            });
            return { wait: true };
        }

        if (output.action === 'notify_appeal') {
            await this.saveAppeal(incident, output.appealText);  // и для TikTok без текста — шаги
            return await this.escalate(incident, `${escapeHtml(output.messageRu)}${this.appealHtml(incident, output.appealText)}`, 'notify_appeal');
        }

        // reedit_clip
        const result = await this.reedit(incident, output.reeditInstructions || '');
        if (!result) {
            if (!campaign) {
                return await this.escalate(incident, `${escapeHtml(output.messageRu)}\nПеремонтировать не из чего (нет исходника).`, 'reedit_clip');
            }
            await this.saveAppeal(incident, output.appealText);
            return await this.escalate(incident, `${escapeHtml(output.messageRu)}\nПеремонтировать не из чего (нет исходника).${this.appealHtml(incident, output.appealText)}`, 'notify_appeal');
        }
        await this.fixed(
            incident,
            'reedit_clip',
            result,
            `${escapeHtml(output.messageRu)}\n\n✂️ Перемонтирую: новый клип #${result.newClipId} только для ${incident.details.platform}. Придёт на модерацию.${this.appealHtml(incident, output.appealText)}`,
        );
        return result;
    }

    /** Новая версия клипа из того же окна, только для площадки с проблемой. Через Editor и модерацию. */
    private async reedit(incident: Incident, instructions: string) {
        const original = await this.clipRepository.findOne(incident.details.clipId);
        const source = original && (await original.$get('source'));
        if (!original?.meta?.candidate || !source?.localPath) return null;
        const clip = await this.clipService.createCandidate({
            sourcePath: source.localPath,
            sourceId: source.id,
            streamer: original.streamer,
            streamerUrl: original.meta.streamerUrl,
            game: original.game,
            campaignKey: original.campaignKey || undefined,
            windowStart: original.meta.candidate.windowStart,
            windowLength: original.meta.candidate.windowLength,
            idea: `RE-EDIT of clip #${original.id} — its ${incident.details.platform} post got 0 views (likely flagged as unoriginal/low quality). Make a clearly more transformed version. ${instructions}`,
            platforms: [incident.details.platform],
            reeditOf: original.id,
            layout: original.meta.layout,
            scoutTargetId: original.meta.scoutTargetId,
            platformPill: original.meta.platformPill,
        });
        return { newClipId: clip.id, originalClipId: original.id };
    }

    // ================================================================ helpers

    /** Завести инцидент (если новый) и сразу отработать его. */
    private async open(data: IIncidentAttrs, handle: (incident: Incident) => Promise<any>) {
        const incident = await this.incidentRepository.createIfNew(data);
        if (!incident) return;
        try {
            await handle(incident);
        } catch (error) {
            this.logger.error(`incident #${incident.id} handler: ${error.message}`);
            await this.escalate(incident, `Пытался починить, но упал: <code>${escapeHtml(String(error.message).slice(0, 300))}</code>`);
        }
    }

    private async fixed(incident: Incident, action: string, result: Record<string, any>, messageHtml: string) {
        await this.incidentRepository.update(incident.id, { status: IncidentStatusEnum.FIXED, action, actionResult: result, resolvedAt: new Date() });
        await this.telegramService.notify(`🛡 <b>Guardian починил</b>\n${messageHtml}`, { silent: true });
    }

    private async escalate(incident: Incident, messageHtml: string, action: string | null = null) {
        await this.incidentRepository.update(incident.id, { status: IncidentStatusEnum.ESCALATED, ...(action ? { action } : {}) });
        const icon = incident.severity === 'critical' ? '🚨' : '⚠️';
        await this.telegramService.notify(`${icon} <b>Guardian: ${escapeHtml(incident.summary)}</b>\n${messageHtml}`);
    }

    /** Шаги и текст апелляции для Telegram (только если есть текст). */
    private appealHtml(incident: Incident, appealText: string | null) {
        const platform = incident.details?.platform;
        const steps = APPEAL_STEPS[platform] || '';
        const text = APPEAL_WITHOUT_TEXT.includes(platform) || !appealText ? '' : `\n\nТекст:\n<code>${escapeHtml(appealText)}</code>`;
        return `\n\n<b>Апелляция</b> (меньше минуты в приложении):\n${escapeHtml(steps)}${incident.details?.url ? `\nПост: ${escapeHtml(incident.details.url)}` : ''}${text}`;
    }

    /** Текст и шаги — в инцидент, чтобы на дашборде была кнопка «Скопировать». */
    private async saveAppeal(incident: Incident, appealText: string | null) {
        const platform = incident.details?.platform;
        await this.incidentRepository.update(incident.id, {
            actionResult: {
                ...(incident.actionResult || {}),
                appealText: APPEAL_WITHOUT_TEXT.includes(platform) ? null : appealText,
                appealSteps: APPEAL_STEPS[platform] || null,
            },
        });
    }

    private async mechQueuePending() {
        return await this.mechQueueService.pending();
    }

    private median(values: number[]) {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    }
}
