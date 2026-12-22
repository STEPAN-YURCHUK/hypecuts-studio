import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { existsSync, statSync } from 'fs';
import { join } from 'path';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { TwitchService } from 'src/infrastructure/twitch/services/twitch.service';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { YoutubeService } from 'src/infrastructure/youtube/services/youtube.service';
import { ScoutTargetPlatformEnum } from '../../scout-target/enums/scout-target-platform.enum';
import { DesignService } from 'src/modules/clip-manager/design/services/design.service';
import { ScoutTargetService } from '../../scout-target/services/scout-target.service';
import { ScoutTarget } from '../../scout-target/models/scout-target.model';
import { ScoutTargetKindEnum } from '../../scout-target/enums/scout-target-kind.enum';
import { TwitchChatMinute, TwitchVod } from 'src/infrastructure/twitch/types/twitch.types';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentRunRepository } from 'src/modules/agent-manager/agent-run/repositories/agent-run.repository';
import { AgentRun } from 'src/modules/agent-manager/agent-run/models/agent-run.model';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { SourceRepository } from '../../source/repositories/source.repository';
import { SourceStatusEnum } from '../../source/enums/source-status.enum';
import { ScoutRunRepository } from '../repositories/scout-run.repository';
import { ScoutRunStatusEnum } from '../enums/scout-run-status.enum';
import { ScoutMoment, ScoutPick } from '../types/scout-moment.type';
import { ScoutRunParams } from '../types/scout-run-params.type';
import { ScoutJob } from '../types/scout-jobs.type';
import { SCOUT_DECISION_SCHEMA } from '../constants/scout-agent.constants';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { PlaybookService } from 'src/modules/analytics-manager/playbook/services/playbook.service';
import {
    CHAT_PEAK_MIN_MESSAGES,
    CHAT_PEAK_MIN_MESSAGES_YOUTUBE,
    CHAT_PEAK_RATIO,
    CHAT_PEAKS_PER_VOD,
    CHAT_WINDOW_LEAD_SEC,
    CHAT_WINDOW_LENGTH_SEC,
    SCOUT_DOWNLOAD_DIR,
    SCOUT_MAX_AGE_DAYS,
    SCOUT_MAX_PER_RUN,
    SCOUT_MANUAL_MAX_PER_RUN,
    SCOUT_OUR_CLIPS_IN_PROMPT,
    SCOUT_SAME_MOMENT_SEC,
    SCOUT_DECIDE_TIMEOUT_MS,
    SCOUT_MANUAL_MIN,
    SCOUT_CHAT_SCAN_HOURS,
    SCOUT_MAX_VODS_PER_TARGET,
    SCOUT_LIVE_TAIL_SEC,
    SCOUT_STOCK_HORIZON_H,
    SCOUT_STOCK_TARGET,
    SCOUT_GAME_CLIPS_PER_TARGET,
} from '../constants/scout.constants';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

type ScoutDecision = { picks: ScoutPick[]; skipped: { momentId: string; reason: string }[] };

/**
 * Scout: свежие VOD стримеров → моменты (пики чата, клипы зрителей) → выбор агента →
 * скачанные окна → кандидаты Editor'у.
 *
 *   SCOUT_SCAN   (mech)  Twitch GQL: VOD, клипы, чат по минутам; моменты без уже скачанных
 *   SCOUT_DECIDE (agent) какие моменты брать, подсказка Editor'у
 *   SCOUT_FETCH  (mech)  скачать окна, завести кандидатов (по одному, идемпотентно по pick.clipId)
 *
 * Запуск: крон 10:00 и 18:00 по Киеву или кнопка в дашборде с подсказками.
 */
@Injectable()
export class ScoutService implements OnModuleInit {
    private readonly logger = new Logger(ScoutService.name);
    private readonly home: string;

    constructor(
        private readonly configService: ConfigService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly agentRunRepository: AgentRunRepository,
        private readonly twitchService: TwitchService,
        private readonly renderService: RenderService,
        private readonly youtubeService: YoutubeService,
        private readonly scoutTargetService: ScoutTargetService,
        private readonly designService: DesignService,
        private readonly telegramService: TelegramService,
        private readonly clipService: ClipService,
        private readonly sourceRepository: SourceRepository,
        private readonly scoutRunRepository: ScoutRunRepository,
        private readonly playbookService: PlaybookService,
        private readonly settingService: SettingService,
    ) {
        this.home = configService.get<string>('HYPECUTS_HOME');
    }

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.SCOUT_SCAN, (data: ScoutJob) => this.scan(data));
        this.agentJobRegistryService.register(AGENT_JOB.SCOUT_DECIDE, (data: ScoutJob, job) => this.decide(data, job));
        this.mechJobRegistryService.register(MECH_JOB.SCOUT_FETCH, (data: ScoutJob) => this.fetch(data));
    }

    @Cron('0 10,18 * * *', { name: CRON_TASK.SCOUT, timeZone: 'Europe/Kiev' })
    async onSchedule() {
        // Guardian ставит паузу, когда подписка почти исчерпана
        if (await this.settingService.agentsPaused()) return;
        await this.start({}, 'cron');
    }

    /** Последний запуск — Guardian не дёргает Scout, если тот работал недавно. */
    async lastRunAt(): Promise<Date | null> {
        return (await this.scoutRunRepository.findRecent(1))[0]?.createdAt ?? null;
    }

    async start(params: ScoutRunParams, trigger: 'cron' | 'manual') {
        const run = await this.scoutRunRepository.create({ trigger, params, status: ScoutRunStatusEnum.SCANNING });
        await this.mechQueueService.enqueue<ScoutJob>(MECH_JOB.SCOUT_SCAN, { runId: run.id }, { jobId: `scout-scan-${run.id}`, attempts: 2 });
        return run;
    }

    async findRecent(limit = 20) {
        return await this.scoutRunRepository.findRecent(limit);
    }

    async findVods(limit = 30) {
        return await this.sourceRepository.findVods(limit);
    }

    /**
     * Полный путь запуска для дашборда: что делал Scout (шаги агента), и по каждому моменту —
     * клип и все запуски Editor с их шагами и решениями. Пока агент работает, шаги дописываются.
     */
    async trace(id: number) {
        const run = await this.scoutRunRepository.findOne(id);
        if (!run) throw new HttpException('scout_run_not_found', HttpStatus.NOT_FOUND);
        const clipIds = (run.picks || []).map((p) => p.clipId).filter(Boolean);
        const [scoutRuns, clipRuns, clips] = await Promise.all([
            this.agentRunRepository.findByEntity('scout_run', [id]),
            this.agentRunRepository.findByEntity('clip', clipIds),
            Promise.all(clipIds.map((clipId) => this.clipService.findOneRaw(clipId))),
        ]);
        return {
            id: run.id,
            status: run.status,
            agentRuns: scoutRuns.map((r) => this.runView(r)),
            picks: (run.picks || []).map((pick) => {
                const clip = clips.find((c) => c?.id === pick.clipId);
                return {
                    momentId: pick.momentId,
                    stage: pick.stage || null,
                    stageAt: pick.stageAt || null,
                    error: pick.error || null,
                    clip: clip
                        ? {
                              id: clip.id,
                              status: clip.status,
                              editorStage: clip.meta?.editorStage || null,
                              hook1: clip.hook1,
                              hook2: clip.hook2,
                              lengthSec: clip.lengthSec,
                              revision: clip.revision,
                              agentNotes: clip.agentNotes,
                              reviewComment: clip.reviewComment,
                              renderedAt: clip.meta?.render?.at || null,
                              createdAt: clip.createdAt,
                              updatedAt: clip.updatedAt,
                          }
                        : null,
                    agentRuns: clipRuns.filter((r) => r.entityId === pick.clipId).map((r) => this.runView(r)),
                };
            }),
        };
    }

    /** Запуск агента коротко: какая задача, итог (без длинных полей), шаги. */
    private runView(r: AgentRun) {
        const result = r.result && typeof r.result === 'object' ? r.result : null;
        const keep = ['decision', 'reason', 'hook1', 'hook2', 'startSec', 'lengthSec', 'ok', 'issues', 'fix', 'skipped'];
        return {
            id: r.id,
            agent: r.agent,
            task: (/TASK\s+([\w_]+)/.exec(r.prompt || '') || [])[1] || null,
            status: r.status,
            model: r.model,
            startedAt: r.startedAt,
            finishedAt: r.finishedAt,
            durationMs: r.durationMs,
            error: r.error ? r.error.slice(0, 300) : null,
            result: result
                ? {
                      ...Object.fromEntries(keep.filter((k) => result[k] !== undefined).map((k) => [k, result[k]])),
                      ...(Array.isArray(result.picks) ? { picked: result.picks.length } : {}),
                  }
                : null,
            steps: r.steps || [],
        };
    }

    // ---------------------------------------------------------------- SCAN

    private async scan({ runId }: ScoutJob) {
        const run = await this.scoutRunRepository.findOne(runId);
        if (!run || run.status !== ScoutRunStatusEnum.SCANNING) return { skipped: true };
        try {
            const params = run.params || {};
            const stock = await this.clipService.coverage(SCOUT_STOCK_HORIZON_H);
            const deficit = Math.max(0, SCOUT_STOCK_TARGET - stock);
            // Человек нажал «найти» — значит, клипы нужны, даже если по счётчику запас есть
            const needed = params.count
                ? Math.min(SCOUT_MANUAL_MAX_PER_RUN, params.count)
                : Math.min(SCOUT_MAX_PER_RUN, run.trigger === 'manual' ? Math.max(SCOUT_MANUAL_MIN, deficit) : deficit);

            // Явная ссылка от человека — берём её без голосования агента
            if (params.url) {
                const moment = await this.momentFromLink(params.url);
                const pick: ScoutPick = { momentId: moment.id, game: await this.labelOf(moment), idea: params.idea || moment.detail, reason: 'ссылка из подсказки' };
                await this.scoutRunRepository.update(run.id, { needed: 1, moments: [moment], picks: [pick], status: ScoutRunStatusEnum.FETCHING });
                await this.mechQueueService.enqueue<ScoutJob>(MECH_JOB.SCOUT_FETCH, { runId }, { jobId: `scout-fetch-${runId}`, attempts: 2 });
                return { link: true };
            }

            if (needed === 0) {
                await this.finish(run.id, ScoutRunStatusEnum.NOTHING_NEEDED, { needed: 0 });
                return { stock };
            }

            const failures: string[] = [];
            const moments = await this.collectMoments(params, failures);
            await this.scoutRunRepository.update(run.id, { needed, moments });
            if (!moments.length && failures.length) {
                // Источник не ответил — это не «ничего нет», а сбой: так и говорим
                await this.finish(run.id, ScoutRunStatusEnum.FAILED, { error: `sources failed: ${failures.join(' | ')}`.slice(0, 2000) });
                await this.telegramService.notify(`⚠️ Scout: не смог опросить источники — ${escapeHtml(failures.join('; ')).slice(0, 600)}. Запусти ещё раз позже.`);
                return { moments: 0, failures };
            }
            if (!moments.length) {
                await this.finish(run.id, ScoutRunStatusEnum.DONE, { error: 'no fresh moments found' });
                await this.telegramService.notify(`🔭 Scout: свежих моментов не нашёл (нужно было ${needed})`, { silent: true });
                return { moments: 0 };
            }

            await this.scoutRunRepository.update(run.id, { status: ScoutRunStatusEnum.DECIDING });
            await this.agentQueueService.enqueue<ScoutJob>(AGENT_JOB.SCOUT_DECIDE, { runId }, { jobId: `scout-decide-${runId}`, attempts: 2 });
            return { needed, moments: moments.length };
        } catch (error) {
            await this.finish(run.id, ScoutRunStatusEnum.FAILED, { error: String(error.message).slice(0, 2000) });
            throw error;
        }
    }

    private async collectMoments(params: ScoutRunParams, failures: string[] = []): Promise<ScoutMoment[]> {
        const maxAgeDays = params.periodDays || SCOUT_MAX_AGE_DAYS;
        const targets = (await this.scoutTargetService.findActive()).filter(
            (t) =>
                (!params.targetIds?.length || params.targetIds.includes(t.id)) &&
                (!params.streamers?.length || params.streamers.includes(t.title)),
        );
        const moments: ScoutMoment[] = [];
        for (const target of targets) {
            try {
                moments.push(
                    ...(target.kind === ScoutTargetKindEnum.GAME ? await this.gameMoments(target, maxAgeDays) : await this.streamerMoments(target, maxAgeDays)),
                );
            } catch (error) {
                // Один сломанный источник (канал переименован, категория пропала) не валит весь скан
                this.logger.warn(`scout target #${target.id} ${target.title}: ${error.message}`);
                failures.push(`${target.title}: ${error.message}`);
            }
        }
        return await this.withoutAlreadyFetched(this.mergeSameMoment(moments));
    }

    /** YouTube-стример: прошедшие эфиры → пики повтора чата + «самые пересматриваемые» отрезки. */
    private async youtubeMoments(target: ScoutTarget, maxAgeDays: number): Promise<ScoutMoment[]> {
        const filters = target.gameFilter.map((g) => g.toLowerCase());
        const streams = (await this.youtubeService.recentVideos(target.youtubeHandle, maxAgeDays)).filter(
            (s) => !filters.length || filters.some((f) => s.title.toLowerCase().includes(f)),
        );
        const base = { targetId: target.id, streamer: target.title, streamerLogin: target.youtubeHandle.toLowerCase(), youtube: true };
        const moments: ScoutMoment[] = [];
        for (const stream of streams) {
            // У YouTube нет поля «игра» — угадываем CoD по названию, иначе пусть будет название эфира
            const game = /warzone|call of duty|\bcod\b|mw[0-9]|black ops|dmz/i.test(stream.title) ? 'Call of Duty: Warzone' : null;
            const vod = { id: `yt-${stream.id}`, title: stream.title, lengthSeconds: stream.lengthSeconds, createdAt: stream.createdAt, game };
            const source = await this.sourceRepository.upsertVod({ streamer: target.title, vodId: vod.id, title: vod.title, lengthSeconds: vod.lengthSeconds, createdAt: vod.createdAt, game, youtube: true });
            // Повтор чата есть только у эфиров; у обычных видео сигнал — «самые пересматриваемые» и просмотры
            let chat: TwitchChatMinute[] = source.meta?.chat;
            if (stream.kind === 'video') chat = [];
            else if (!chat || source.meta?.chatScannedLength !== vod.lengthSeconds) {
                chat = await this.youtubeService.chatByMinute(stream.id);
                const median = this.median(chat.map((m) => m.count));
                chat = chat.map((m) => (m.count >= median * CHAT_PEAK_RATIO ? m : { ...m, samples: [] }));
                await this.sourceRepository.patchMeta(source.id, { chat, chatScannedLength: vod.lengthSeconds, chatScannedAt: new Date() }, SourceStatusEnum.SCANNED);
            }
            moments.push(...this.chatPeaks(target.title, vod, chat, CHAT_PEAK_MIN_MESSAGES_YOUTUBE).map((m) => ({ ...m, ...base })));

            const hours = Math.max(1, (Date.now() - new Date(stream.createdAt).getTime()) / 3_600_000);
            const what = stream.kind === 'video' ? `YouTube video "${stream.title}" (${stream.viewCount} views, ~${Math.round(stream.viewCount / hours)} views/h)` : 'YouTube stream';
            for (const h of [...stream.heatmap].sort((a, b) => b.value - a.value).slice(0, 3)) {
                if (h.value < 0.5) continue;
                moments.push({
                    id: `replay:${stream.id}:${Math.round(h.start)}`,
                    ...base,
                    vodId: vod.id,
                    vodTitle: vod.title,
                    vodCreatedAt: vod.createdAt,
                    game,
                    windowStart: Math.max(0, Math.min(h.start - 60, stream.lengthSeconds - 150)),
                    windowLength: Math.min(150, stream.lengthSeconds),
                    at: h.start,
                    signal: 'replay',
                    score: Math.round(h.value * 100) / 100,
                    detail: `${what}: "most replayed" segment (${Math.round(h.value * 100)}% of peak)`,
                    samples: [],
                });
            }

            // Таймкоды в комментах — особенно для обычных видео, где нет ни чата, ни часто «самых пересматриваемых»
            // Комменты прибывают — кэш на 12 ч
            const fresh = source.meta?.commentStampsAt && Date.now() - new Date(source.meta.commentStampsAt).getTime() < 12 * 3_600_000;
            const stamps: Awaited<ReturnType<YoutubeService['commentTimestamps']>> = fresh ? source.meta.commentStamps : await this.youtubeService.commentTimestamps(stream.id);
            if (!fresh) await this.sourceRepository.patchMeta(source.id, { commentStamps: stamps, commentStampsAt: new Date() });
            for (const s of stamps.slice(0, 3)) {
                if (s.count < 2 && s.likes < 5) continue;
                moments.push({
                    id: `comments:${stream.id}:${Math.round(s.at)}`,
                    ...base,
                    vodId: vod.id,
                    vodTitle: vod.title,
                    vodCreatedAt: vod.createdAt,
                    game,
                    windowStart: Math.max(0, Math.min(s.at - 45, stream.lengthSeconds - 150)),
                    windowLength: Math.min(150, stream.lengthSeconds),
                    at: s.at,
                    signal: 'comments',
                    score: s.count * 5 + s.likes,
                    detail: `${what}: ${s.count} top comment(s) point here (${s.likes} likes)`,
                    samples: s.samples,
                });
            }
        }
        return moments;
    }

    /** Стример: Twitch и/или YouTube (если у источника указаны оба канала — ищем на обоих). */
    private async streamerMoments(target: ScoutTarget, maxAgeDays: number): Promise<ScoutMoment[]> {
        if (target.platform === ScoutTargetPlatformEnum.YOUTUBE) return await this.youtubeMoments(target, maxAgeDays);
        const moments = await this.twitchMoments(target, maxAgeDays);
        if (target.youtubeHandle) {
            moments.push(
                ...(await this.youtubeMoments(target, maxAgeDays).catch((error) => {
                    this.logger.warn(`youtube @${target.youtubeHandle}: ${error.message}`);
                    return [] as ScoutMoment[];
                })),
            );
        }
        return moments;
    }

    /** Twitch: свежие VOD (нужных игр) → пики чата + клипы зрителей. */
    private async twitchMoments(target: ScoutTarget, maxAgeDays: number): Promise<ScoutMoment[]> {
        const since = Date.now() - maxAgeDays * 86400_000;
        const filters = target.gameFilter.map((g) => g.toLowerCase());
        const gameOk = (game: string | null) => !filters.length || filters.some((f) => (game || '').toLowerCase().includes(f));
        const channel = await this.twitchService.channel(target.twitchLogin, Math.max(7, maxAgeDays));
        // Свежесть — по КОНЦУ эфира: марафон, начатый 4 дня назад и шедший до вчера, свежий
        const fresh = channel.vods.filter((v) => new Date(v.createdAt).getTime() + v.lengthSeconds * 1000 >= since).slice(0, SCOUT_MAX_VODS_PER_TARGET);
        // Фильтр игр — по главам эфира: категория меняется посреди стрима (Just Chatting → GTA)
        const ranges = new Map<string, { start: number; end: number; game: string }[]>();
        for (const v of fresh) {
            if (!filters.length) continue;
            const chapters = await this.twitchService.vodChapters(v.id);
            const ok = chapters.length ? chapters.filter((c) => gameOk(c.game)).map((c) => ({ start: c.start, end: c.start + c.length, game: c.game })) : gameOk(v.game) ? [{ start: 0, end: v.lengthSeconds, game: v.game }] : [];
            ranges.set(v.id, ok);
        }
        const inRange = (vodId: string, at: number) => !filters.length || (ranges.get(vodId) || []).some((r) => at >= r.start && at <= r.end);
        const vods = fresh
            .filter((v) => !filters.length || (ranges.get(v.id) || []).length > 0)
            .map((v, i) =>
                // Идущий эфир берём тоже, но без последних минут: VOD ещё пишется, чат догоняет
                channel.isLive && i === 0 && v.id === channel.vods[0].id ? { ...v, lengthSeconds: Math.max(0, v.lengthSeconds - SCOUT_LIVE_TAIL_SEC) } : v,
            )
            .filter((v) => v.lengthSeconds > 600);
        const base = { targetId: target.id, streamer: target.title, streamerLogin: target.twitchLogin };
        const moments: ScoutMoment[] = [];

        for (const vod of vods) {
            const source = await this.sourceRepository.upsertVod({ streamer: target.title, vodId: vod.id, title: vod.title, lengthSeconds: vod.lengthSeconds, createdAt: vod.createdAt, game: vod.game });
            // Длинные эфиры (марафоны по 40+ ч) — только последние часы и не старше `since`:
            // на весь VOD не хватит страниц чата, а старое всё равно не нужно
            // С фильтром игр — чат только в нужных главах (последние часы последней из них)
            const wanted = ranges.get(vod.id);
            const scanEnd = wanted?.length ? Math.min(vod.lengthSeconds, Math.max(...wanted.map((r) => r.end))) : vod.lengthSeconds;
            const scanStart = wanted?.length ? Math.min(...wanted.map((r) => r.start)) : 0;
            const fromSec = Math.max(scanStart, scanEnd - SCOUT_CHAT_SCAN_HOURS * 3600, Math.floor((since - new Date(vod.createdAt).getTime()) / 1000), 0);
            let chat: TwitchChatMinute[] = source.meta?.chat;
            if (!chat || source.meta?.chatScannedLength !== vod.lengthSeconds || (source.meta?.chatScannedFrom || 0) !== fromSec) {
                chat = await this.twitchService.chatByMinute(vod.id, vod.lengthSeconds, fromSec);
                // В базе — счётчики всех минут и примеры только у заметных (JSON не раздуваем)
                const median = this.median(chat.map((m) => m.count));
                chat = chat.map((m) => (m.count >= median * CHAT_PEAK_RATIO ? m : { ...m, samples: [] }));
                await this.sourceRepository.patchMeta(source.id, { chat, chatScannedLength: vod.lengthSeconds, chatScannedFrom: fromSec, chatScannedAt: new Date() }, SourceStatusEnum.SCANNED);
            }
            moments.push(
                ...this.chatPeaks(target.title, vod, chat)
                    .filter((m) => inRange(vod.id, m.at))
                    // Игра момента — из его главы (пилюля GTA V, а не «Just Chatting» начала эфира)
                    .map((m) => ({ ...m, ...base, game: wanted?.find((r) => m.at >= r.start && m.at <= r.end)?.game || m.game })),
            );
        }

        const freshVods = new Map(vods.map((v) => [v.id, v]));
        for (const clip of channel.clips) {
            const vod = clip.vodId && freshVods.get(clip.vodId);
            if (!vod || clip.vodOffsetSeconds == null || clip.vodOffsetSeconds > vod.lengthSeconds) continue;
            // У клипа своя категория — точнее глав
            if (filters.length && !(clip.game ? gameOk(clip.game) : inRange(vod.id, clip.vodOffsetSeconds))) continue;
            moments.push({
                id: `clip:${clip.slug}`,
                ...base,
                clipSlug: clip.slug,
                vodId: vod.id,
                vodTitle: vod.title,
                vodCreatedAt: vod.createdAt,
                game: clip.game || vod.game,
                // Клип зрителей короткий — берём с запасом: подводка до и реакция после
                windowStart: Math.max(0, clip.vodOffsetSeconds - 30),
                windowLength: Math.min(180, clip.durationSeconds + 90),
                at: clip.vodOffsetSeconds,
                signal: 'clip',
                score: clip.viewCount,
                detail: `viewer clip "${clip.title}" — ${clip.viewCount} views${this.velocity(clip.viewCount, clip.createdAt)}, ${clip.durationSeconds}s`,
                samples: [],
            });
        }
        return moments;
    }

    /** Игра: самые просматриваемые клипы категории Twitch за период — от любых стримеров. */
    private async gameMoments(target: ScoutTarget, maxAgeDays: number): Promise<ScoutMoment[]> {
        const clips = await this.twitchService.gameClips(target.twitchGame, Math.max(7, maxAgeDays), target.languages);
        return clips
            .filter((c) => c.viewCount >= target.minViews && c.durationSeconds >= 8)
            .slice(0, SCOUT_GAME_CLIPS_PER_TARGET)
            .map((clip) => {
                const withVod = Boolean(clip.vodId && clip.vodOffsetSeconds != null);
                return {
                    id: `gclip:${clip.slug}`,
                    targetId: target.id,
                    streamer: clip.broadcasterName || clip.broadcasterLogin,
                    streamerLogin: clip.broadcasterLogin,
                    clipSlug: clip.slug,
                    // Без VOD окно = сам клип (псевдо-id, чтобы не скачать дважды)
                    vodId: withVod ? clip.vodId : `clip-${clip.slug}`,
                    vodTitle: clip.title,
                    vodCreatedAt: clip.createdAt,
                    game: clip.game || target.twitchGame,
                    windowStart: withVod ? Math.max(0, clip.vodOffsetSeconds - 30) : 0,
                    windowLength: withVod ? Math.min(180, clip.durationSeconds + 90) : clip.durationSeconds,
                    at: withVod ? clip.vodOffsetSeconds : 0,
                    signal: 'game_clip' as const,
                    score: clip.viewCount,
                    detail: `top ${target.title} clip by ${clip.broadcasterName} "${clip.title}" — ${clip.viewCount} views${this.velocity(clip.viewCount, clip.createdAt)}, ${clip.durationSeconds}s; label ${target.label}`,
                    samples: [],
                };
            });
    }

    /** «, 6 h old, ~120 views/h» — скорость важнее общего числа (плейбук Scout). */
    private velocity(views: number, createdAt?: string | null) {
        const hours = createdAt ? (Date.now() - new Date(createdAt).getTime()) / 3_600_000 : NaN;
        if (!Number.isFinite(hours) || hours <= 0) return '';
        const age = hours < 48 ? `${Math.max(1, Math.round(hours))} h old` : `${Math.round(hours / 24)} d old`;
        return `, ${age}, ~${Math.round(views / Math.max(1, hours))} views/h`;
    }

    private chatPeaks(streamer: string, vod: TwitchVod, chat: TwitchChatMinute[], minMessages = CHAT_PEAK_MIN_MESSAGES): ScoutMoment[] {
        const median = Math.max(1, this.median(chat.map((m) => m.count)));
        const peaks = chat
            .filter((m) => m.count >= minMessages && m.count / median >= CHAT_PEAK_RATIO)
            .sort((a, b) => b.count - a.count);
        const picked: TwitchChatMinute[] = [];
        for (const peak of peaks) {
            // Соседние минуты одного всплеска — один момент
            if (picked.some((p) => Math.abs(p.minute - peak.minute) <= 2)) continue;
            picked.push(peak);
            if (picked.length >= CHAT_PEAKS_PER_VOD) break;
        }
        return picked.map((m) => ({
            id: `chat:${vod.id}:${m.minute}`,
            streamer,
            vodId: vod.id,
            vodTitle: vod.title,
            vodCreatedAt: vod.createdAt,
            game: vod.game,
            windowStart: Math.max(0, m.minute * 60 - CHAT_WINDOW_LEAD_SEC),
            windowLength: CHAT_WINDOW_LENGTH_SEC,
            at: m.minute * 60,
            signal: 'chat',
            score: Math.round((m.count / median) * 10) / 10,
            detail: `chat ${m.count} msgs/min (×${(m.count / median).toFixed(1)} vs median ${median})`,
            samples: m.samples,
        }));
    }

    /** Не берём то, что уже скачивали (окно того же VOD ближе 2 минут). */
    /**
     * Один и тот же момент часто приходит дважды: пик чата + клип зрителя, или два соседних пика.
     * В одном VOD ближе SCOUT_SAME_MOMENT_SEC — оставляем сильнейший, сигналы склеиваем в detail.
     */
    private mergeSameMoment(moments: ScoutMoment[]) {
        const result: ScoutMoment[] = [];
        for (const m of [...moments].sort((a, b) => b.score - a.score)) {
            const twin = result.find((r) => r.vodId === m.vodId && Math.abs(r.at - m.at) < SCOUT_SAME_MOMENT_SEC);
            if (twin) twin.detail = `${twin.detail} · also ${m.signal}: ${m.detail}`.slice(0, 400);
            else result.push({ ...m });
        }
        return result;
    }

    /** Наши клипы этих стримеров — Scout не должен брать то же событие второй раз (другой VOD, перезалив на YouTube, импорт). */
    private async ourClipsList(streamers: string[]) {
        const clips = await this.clipService.findByStreamers(streamers, SCOUT_OUR_CLIPS_IN_PROMPT);
        return clips.map((c) => {
            const vod = (c as any).source?.meta?.vodId;
            const at = c.meta?.momentAtSec ?? (c.meta?.vodOffsetSec != null ? c.meta.vodOffsetSec + (c.startSec || 0) : null);
            const where = vod ? ` | VOD ${vod}${at != null ? ` @ ${this.hms(at)}` : ''}` : '';
            const text = [c.hook1, c.hook2].filter(Boolean).join(' / ') || c.caption?.slice(0, 80) || '—';
            return `#${c.id} | ${c.streamer} | ${c.createdAt.toISOString().slice(0, 10)} | ${c.status}${where} | ${text}${c.caption ? ` | «${c.caption.slice(0, 90)}»` : ''}`;
        });
    }

    private async withoutAlreadyFetched(moments: ScoutMoment[]) {
        const windows = await this.sourceRepository.findWindowsByVods([...new Set(moments.map((m) => m.vodId))]);
        return moments.filter(
            (m) => !windows.some((w) => w.meta?.vodId === m.vodId && Math.abs((w.meta?.startSec ?? -1e9) - m.windowStart) < 120),
        );
    }

    private async momentFromLink(url: string): Promise<ScoutMoment> {
        const link = await this.twitchService.resolveLink(url);
        const target = (await this.scoutTargetService.findActive()).find((t) => t.twitchLogin === link.login.toLowerCase());
        return {
            id: `link:${link.vod.id}:${link.at}`,
            targetId: target?.id,
            streamer: target?.title || link.login,
            streamerLogin: link.login.toLowerCase(),
            vodId: link.vod.id,
            vodTitle: link.vod.title,
            vodCreatedAt: link.vod.createdAt,
            game: link.vod.game,
            windowStart: Math.max(0, link.at - 40),
            windowLength: Math.min(180, Math.max(120, link.durationSeconds + 90)),
            at: link.at,
            signal: 'link',
            score: 0,
            detail: link.durationSeconds ? `clip "${link.title}"` : `VOD "${link.title}" @ ${link.at}s`,
            samples: [],
        };
    }

    // ---------------------------------------------------------------- DECIDE

    private async decide({ runId }: ScoutJob, job: Job<ScoutJob>) {
        const run = await this.scoutRunRepository.findOne(runId);
        if (!run || run.status !== ScoutRunStatusEnum.DECIDING) return { skipped: true };

        const list = run.moments
            .map((m) =>
                [
                    `${m.id} | ${m.streamer} | VOD ${m.vodCreatedAt.slice(0, 10)} "${m.vodTitle.slice(0, 60)}" | ${m.game} | at ${this.hms(m.at)}`,
                    `   ${m.detail}`,
                    m.samples.length ? `   chat: ${m.samples.map((s) => `«${s}»`).join(' ')}` : '',
                ]
                    .filter(Boolean)
                    .join('\n'),
            )
            .join('\n');

        // Проверка на повтор не должна валить выбор: без списка Scout всё равно отсеет уже скачанные окна
        const ourClips = await this.ourClipsList([...new Set(run.moments.map((m) => m.streamer))]).catch((error) => {
            this.logger.warn(`our clips list failed: ${error.message}`);
            return [] as string[];
        });
        // Обычно выбор занимает < 1 мин; зависший запуск (бывает у CLI) рубим через 6 мин и повторяем.
        // Последняя попытка упала — прогон в FAILED, иначе он навсегда висит «выбирает».
        let result: { output: ScoutDecision; agentRunId: number };
        try {
            result = await this.agentRunnerService.run<ScoutDecision>({
                agent: AgentNameEnum.SCOUT,
                jobId: String(job.id),
                timeoutMs: SCOUT_DECIDE_TIMEOUT_MS,
            prompt: [
                `TASK pick. Need ${run.needed} new clip(s). Return up to ${run.needed * 2} picks, BEST FIRST: the backend takes the first ${run.needed} that download fine and have a facecam, the rest are backups.`,
                run.params?.idea ? `Human hint: ${run.params.idea}` : '',
                run.params?.streamers?.length ? `Human wants streamers: ${run.params.streamers.join(', ')}` : '',
                await this.playbookService.rulesFor('scout'),
                '',
                `OUR CLIPS of these streamers (newest first). Do NOT pick a moment that is the same event as one of these — same fight / kill / quote / joke, even from another VOD, a YouTube re-upload or a viewer clip. When unsure, compare the chat lines and VOD time with the hook/caption; skip duplicates:`,
                ourClips.length ? ourClips.join('\n') : '(none yet)',
                '',
                `MOMENTS (${run.moments.length}):`,
                list,
            ]
                .filter((l) => l !== '')
                .join('\n'),
            model: AGENT_MODEL.SCOUT,
            jsonSchema: SCOUT_DECISION_SCHEMA,
            maxTurns: 4,
            entityType: 'scout_run',
            entityId: run.id,
            });
        } catch (error) {
            if (job.attemptsMade + 1 >= (job.opts.attempts || 1)) {
                await this.finish(run.id, ScoutRunStatusEnum.FAILED, { error: `decide failed: ${String(error.message).slice(0, 1500)}` });
                await this.telegramService.notify(`⚠️ Scout: прогон #${run.id} не смог выбрать моменты (${escapeHtml(String(error.message).slice(0, 200))}). Следующий прогон по расписанию.`);
            }
            throw error;
        }
        const { output, agentRunId } = result;

        const known = new Map(run.moments.map((m) => [m.id, m]));
        const picks: ScoutPick[] = [];
        for (const p of output.picks.filter((x) => known.has(x.momentId)).slice(0, run.needed * 2)) {
            picks.push({ ...p, game: await this.labelOf(known.get(p.momentId)) });
        }
        await this.scoutRunRepository.update(run.id, {
            picks,
            agentRunId,
            status: picks.length ? ScoutRunStatusEnum.FETCHING : ScoutRunStatusEnum.DONE,
            error: picks.length ? null : `agent picked nothing: ${output.skipped.map((s) => s.reason).join('; ').slice(0, 1000)}`,
            ...(picks.length ? {} : { finishedAt: new Date() }),
        });
        if (picks.length) {
            await this.mechQueueService.enqueue<ScoutJob>(MECH_JOB.SCOUT_FETCH, { runId }, { jobId: `scout-fetch-${runId}`, attempts: 2 });
        }
        return { picks: picks.length, skipped: output.skipped.length };
    }

    // ---------------------------------------------------------------- FETCH

    private async fetch({ runId }: ScoutJob) {
        const run = await this.scoutRunRepository.findOne(runId);
        if (!run || run.status !== ScoutRunStatusEnum.FETCHING) return { skipped: true };

        const picks = [...run.picks];
        for (const [i, pick] of picks.entries()) {
            if (pick.clipId || pick.error) continue;
            // Запасные (без вебки/не скачались первые) — только пока не набрали нужное
            if (picks.filter((p) => p.clipId).length >= (run.needed || 1)) {
                picks[i] = { ...pick, error: 'backup — not needed' };
                continue;
            }
            const moment = run.moments.find((m) => m.id === pick.momentId);
            // Этап — для ленты на дашборде («скачивает», «ищет вебку»)
            const stage = async (name: ScoutPick['stage']) => {
                picks[i] = { ...picks[i], stage: name, stageAt: new Date().toISOString() };
                await this.scoutRunRepository.update(run.id, { picks });
            };
            try {
                await stage('downloading');
                const target = moment.targetId ? await this.scoutTargetService.findOne(moment.targetId).catch(() => null) : null;
                const login = moment.streamerLogin || target?.twitchLogin || moment.streamer.toLowerCase();
                const sourcePath = await this.downloadMoment(moment, login);
                const length = await this.renderService.probeDuration(sourcePath);
                await stage('cam');

                // Вебка: у известного стримера — из настроек, иначе ищем лицо. Без вебки — дизайн «без вебки».
                // Ручные cam/delogo источника сняты с Twitch-эфира; YouTube-видео того же стримера сверстаны иначе — ищем вебку заново
                const ownLayout = !(moment.youtube && target?.platform === ScoutTargetPlatformEnum.TWITCH);
                const cam = (ownLayout && target?.cam) || (await this.renderService.findCam(sourcePath, 0, Math.min(length, 120)));
                const design = await this.designService.pickFor(target?.designId ?? null, Boolean(cam));
                if (!design) throw new Error('no webcam found in the window and no "no webcam" design is set (page «Дизайны»)');

                const source = await this.sourceRepository.findOrCreateWindow({
                    streamer: moment.streamer,
                    vodId: moment.vodId,
                    startSec: Math.round(moment.windowStart),
                    lengthSec: moment.windowLength,
                    localPath: sourcePath,
                    game: moment.game,
                });
                // Клип чужого стримера из категории — заводим его источником, дальше Scout смотрит и его эфиры
                const adopted = target?.kind === ScoutTargetKindEnum.GAME && !moment.youtube ? await this.adoptStreamer(login, moment.streamer, target) : null;
                const clip = await this.clipService.createCandidate({
                    sourcePath,
                    sourceId: source.id,
                    streamer: moment.streamer,
                    // Цель-категория (GAME) — клип чужого стримера: ссылка на его канал, а не на цель
                    streamerUrl: moment.youtube && target?.youtubeHandle ? `youtube.com/@${target.youtubeHandle}` : target?.kind === ScoutTargetKindEnum.STREAMER ? ScoutTargetService.streamerUrl(target) : `twitch.tv/${login}`,
                    platformPill: moment.youtube ? 'YOUTUBE' : undefined,
                    game: pick.game,
                    idea: [pick.idea, `(${moment.detail})`].join(' '),
                    layout: { cam, delogo: (ownLayout && target?.delogo) || 'none' },
                    scoutTargetId: adopted?.id ?? target?.id,
                    designId: design.id,
                    // Окно из VOD — сообщаем Editor, какой отрезок эфира в файле и где сам момент
                    ...(/\/clip_[^/]+\.mp4$/.test(sourcePath) ? {} : { vodOffsetSec: Math.round(moment.windowStart), momentAtSec: Math.max(0, moment.at - moment.windowStart) }),
                });
                picks[i] = { ...pick, sourcePath, clipId: clip.id, error: undefined, stage: 'done', stageAt: new Date().toISOString() };
            } catch (error) {
                this.logger.error(`scout run #${runId} pick ${pick.momentId}: ${error.message}`);
                picks[i] = { ...pick, error: String(error.message).slice(0, 500), stage: 'failed', stageAt: new Date().toISOString() };
            }
            // После каждого — сохраняем: повтор джобы не скачает и не заведёт кандидата дважды
            await this.scoutRunRepository.update(run.id, { picks });
        }

        const ok = picks.filter((p) => p.clipId);
        const failed = picks.filter((p) => p.error && p.error !== 'backup — not needed');
        await this.finish(run.id, ScoutRunStatusEnum.DONE, { picks });
        await this.telegramService.notify(
            `🔭 <b>Scout</b>: ${ok.length} кандидат(а) отдано Editor'у${failed.length ? `, ${failed.length} отбраковано (нет вебки / не скачалось)` : ''}\n` +
                ok.map((p) => `• #${p.clipId} ${escapeHtml(p.reason).slice(0, 120)}`).join('\n'),
            { silent: true },
        );
        return { fetched: ok.length };
    }

    // ---------------------------------------------------------------- utils

    /**
     * Новый стример из категории → источник STREAMER (Twitch) с фильтром по игре категории.
     * Уже есть — возвращаем существующий. Ошибка (Twitch не ответил и т.п.) — null, клип всё равно создаётся.
     */
    private async adoptStreamer(login: string, name: string, game: ScoutTarget): Promise<ScoutTarget | null> {
        try {
            const same = await this.scoutTargetService.findSame({ kind: ScoutTargetKindEnum.STREAMER, platform: ScoutTargetPlatformEnum.TWITCH, twitchLogin: login.toLowerCase(), youtubeHandle: null, twitchGame: null });
            if (same) return same;
            const created = await this.scoutTargetService.create({
                kind: ScoutTargetKindEnum.STREAMER,
                twitch: login,
                gameFilter: game.twitchGame ? [game.twitchGame] : [],
                label: game.label,
                languages: game.languages,
                notes: `Добавлен Scout'ом: нашёл клип в категории «${game.title}»`,
            });
            this.logger.log(`scout: new streamer ${name} (${login}) → source #${created.id}`);
            await this.telegramService.notify(`🆕 Scout нашёл нового стримера <b>${escapeHtml(name)}</b> (twitch.tv/${escapeHtml(login)}) в «${escapeHtml(game.title)}» — добавил в источники. Не нужен — выключи на странице «Источники».`, { silent: true });
            return created;
        } catch (error) {
            this.logger.warn(`scout: adopt streamer ${login} failed: ${error.message}`);
            return null;
        }
    }

    private async finish(runId: number, status: ScoutRunStatusEnum, patch: Record<string, any> = {}) {
        await this.scoutRunRepository.update(runId, { ...patch, status, finishedAt: new Date() });
    }

    /**
     * Окно в исходники/<login>/scout/. VOD (с запасом до и после) — а если он недоступен
     * (удалён, только для сабов) и момент — это клип, качаем сам клип.
     */
    private async downloadMoment(moment: ScoutMoment, login: string) {
        const start = Math.round(moment.windowStart);
        if (moment.vodId.startsWith('yt-')) {
            const path = join(SCOUT_DOWNLOAD_DIR, login, 'scout', `${moment.vodId}_${start}.mp4`);
            if (!existsSync(join(this.home, path))) {
                await this.youtubeService.downloadWindow(moment.vodId.slice(3), start, moment.windowLength, join(this.home, path));
            }
            return path;
        }
        if (!moment.vodId.startsWith('clip-')) {
            const path = join(SCOUT_DOWNLOAD_DIR, login, 'scout', `${moment.vodId}_${start}.ts`);
            // Пустой файл от прошлой неудачной попытки — не кэш, качаем заново
            if (existsSync(join(this.home, path)) && statSync(join(this.home, path)).size > 0) return path;
            try {
                await this.twitchService.downloadWindow(moment.vodId, start, moment.windowLength, join(this.home, path));
                return path;
            } catch (error) {
                if (!moment.clipSlug) throw error;
                this.logger.warn(`vod ${moment.vodId} unavailable (${error.message.slice(0, 120)}) — downloading clip ${moment.clipSlug}`);
                moment.windowStart = 0;
            }
        }
        const path = join(SCOUT_DOWNLOAD_DIR, login, 'scout', `clip_${moment.clipSlug}.mp4`);
        if (!existsSync(join(this.home, path))) await this.twitchService.downloadClip(moment.clipSlug, join(this.home, path));
        return path;
    }

    /** Пилюля игры: подпись источника (GTA VI), иначе WARZONE/DMZ по игре VOD. */
    private async labelOf(moment: ScoutMoment) {
        const target = moment.targetId ? await this.scoutTargetService.findOne(moment.targetId).catch(() => null) : null;
        return target?.label || this.gameOf(moment.game);
    }

    /** Пилюля по игре VOD: Call of Duty → WARZONE/DMZ (как в утверждённых клипах), другие игры — короткое название. */
    private gameOf(game: string | null): string {
        const g = game || '';
        if (!/call of duty|warzone|modern warfare|dmz/i.test(g)) return g ? this.scoutTargetService.shortLabel(g) : 'GAMING';
        return /dmz|modern warfare/i.test(g) && !/warzone/i.test(g) ? 'DMZ' : 'WARZONE';
    }

    private median(values: number[]) {
        if (!values.length) return 0;
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.floor(sorted.length / 2)];
    }

    private hms(sec: number) {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    /** Для контроллера: валидная ли ссылка — проверяем до постановки в очередь. */
    async assertLink(url: string) {
        try {
            await this.twitchService.resolveLink(url);
        } catch (error) {
            throw new HttpException(`scout_bad_link:${error.message}`, HttpStatus.BAD_REQUEST);
        }
    }
}
