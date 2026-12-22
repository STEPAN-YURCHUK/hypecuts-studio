import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { PostyMcpService } from 'src/infrastructure/claude-cli/services/posty-mcp.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { PostRepository } from '../../post/repositories/post.repository';
import { PostStatusEnum } from '../../post/enums/post-status.enum';
import { CrSubmitStatusEnum } from '../../post/enums/cr-submit-status.enum';
import { ContentRewardsSubmitService } from '../../content-rewards/services/content-rewards-submit.service';
import { ListPostsOutput } from '../types/posty-agent-output.type';
import { LIST_POSTS_SCHEMA } from '../constants/posty-agent.constants';
import { YtdlpService } from 'src/infrastructure/ytdlp/services/ytdlp.service';
import { Post } from '../../post/models/post.model';
import { PostPlatformEnum } from '../../post/enums/post-platform.enum';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const MIN = 60_000;
/** Проверяем пост не раньше чем через 3 мин после слота. */
const DUE_AFTER_MS = 3 * MIN;
/** Пока не вышел — повтор через 2 мин… */
const RETRY_MS = 2 * MIN;
/** …но не дольше 25 мин после слота: окно сабмита в Content Rewards — 30 мин. */
const GIVE_UP_AFTER_MS = 25 * MIN;

/**
 * Проверка выхода постов ПАКЕТОМ (12.11): один вызов list_posts на все посты, у которых подошло время,
 * вместо отдельного запуска агента на каждый клип и каждый ретрай.
 *
 *   POSTY_SYNC (agent, Haiku) — ставится на «слот + 3 мин» (одна джоба на слот, сколько бы клипов там ни было),
 *   пока что-то не вышло — перезапускает себя через 2 мин; крон раз в 10 мин страхует после перезапусков.
 *   Агент вызывается, только если есть посты к проверке.
 * Вышедший кампанийный пост сразу уходит в сабмит Content Rewards (окно 30 мин от publishAt).
 */
@Injectable()
export class PostyStatusService implements OnModuleInit {
    private readonly logger = new Logger(PostyStatusService.name);

    constructor(
        private readonly postyMcpService: PostyMcpService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly telegramService: TelegramService,
        private readonly clipService: ClipService,
        private readonly postRepository: PostRepository,
        private readonly contentRewardsSubmitService: ContentRewardsSubmitService,
        private readonly ytdlpService: YtdlpService,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.POSTY_SYNC, (_data, job) => this.sync(job));
        // Старые поклиповые джобы, уже стоящие в Redis, — делают то же самое пакетом
        this.agentJobRegistryService.register(AGENT_JOB.CHECK_PUBLISHED, (_data, job) => this.sync(job));
    }

    /** Поставить проверку на «слот + 3 мин». Один jobId на слот — клипы одного слота проверяются вместе. */
    async enqueueCheck(_clipId: number, slot: Date, mode: 'draft' | 'schedule') {
        // Черновики сами не выходят — проверять нечего
        if (mode === 'draft') return;
        await this.enqueueSync(slot.getTime() + DUE_AFTER_MS, `posty-sync-slot-${slot.getTime()}`);
    }

    /** Страховка: после перезапуска/потерянной джобы — подхватить посты, время которых прошло. */
    @Cron('*/10 * * * *', { name: CRON_TASK.POSTY_SAFETY })
    async safetyNet() {
        const due = (await this.postRepository.findDueScheduled(new Date(Date.now() - 36 * 60 * MIN), new Date(Date.now() - DUE_AFTER_MS))).filter(
            (p) => p.postyPostId && !p.meta?.draft && !p.meta?.overdueNotified,
        );
        if (due.length) await this.enqueueSync(Date.now(), `posty-sync-net-${Math.floor(Date.now() / (10 * MIN))}`);
    }

    private async enqueueSync(runAt: number, jobId: string) {
        await this.agentQueueService.enqueue(AGENT_JOB.POSTY_SYNC, {}, { jobId, delayMs: Math.max(0, runAt - Date.now()), attempts: 2, priority: 1 });
    }

    /**
     * TikTok: сразу после выхода Posty отдаёт ссылку на ПРОФИЛЬ (@hypecutsgg), а Content Rewards нужна
     * ссылка на видео (12.11, первый живой прогон). Ищем видео в профиле по времени публикации (±15 мин)
     * и тексту подписи. null — пока не нашли.
     */
    private async resolveVideoUrl(post: Post, releaseUrl: string, publishAt: Date): Promise<string | null> {
        if (post.platform !== PostPlatformEnum.TIKTOK || /\/video\/\d+/.test(releaseUrl)) return releaseUrl;
        try {
            const videos = await this.ytdlpService.recentTikTok(releaseUrl.replace(/\/$/, ''), 6);
            const captionStart = (post.caption || '').replace(/<[^>]+>/g, '').slice(0, 20).toLowerCase();
            const near = videos.filter((v) => Math.abs(v.timestamp * 1000 - publishAt.getTime()) <= 15 * 60_000);
            const candidates = [...near.filter((v) => captionStart && v.description.toLowerCase().startsWith(captionStart)), ...near];
            for (const video of candidates) {
                const taken = await this.postRepository.findByUrl(video.url);
                if (!taken || taken.id === post.id) return video.url;
            }
        } catch (error) {
            this.logger.warn(`post #${post.id}: tiktok url lookup failed: ${error.message}`);
        }
        return null;
    }

    private async sync(job: Job) {
        const now = Date.now();
        const due = (await this.postRepository.findDueScheduled(new Date(now - 36 * 60 * MIN), new Date(now - DUE_AFTER_MS))).filter(
            // Просроченные (уже сообщили человеку) больше не гоняем через агента
            (p) => p.postyPostId && !p.meta?.draft && !p.meta?.overdueNotified,
        );
        // Ничего не подошло — агента не зовём (бесплатно)
        if (!due.length) return { skipped: 'nothing due' };

        const from = Math.min(...due.map((p) => p.scheduledAt.getTime())) - 5 * MIN;
        const to = Math.max(...due.map((p) => p.scheduledAt.getTime())) + 5 * MIN;
        const { output } = await this.agentRunnerService.run<ListPostsOutput>({
            agent: AgentNameEnum.PUBLISHER,
            jobId: String(job.id),
            prompt: [
                'TASK post_status.',
                `Call list_posts once with fromUtc "${new Date(from).toISOString()}" and toUtc "${new Date(to).toISOString()}".`,
                `Return only the posts whose postId is one of: ${due.map((p) => p.postyPostId).join(', ')}.`,
                'For each: postId, state, releaseUrl (null if none), publishAtUtc, error (null if none).',
            ].join('\n'),
            ...this.postyMcpService.options(['list_posts']),
            jsonSchema: LIST_POSTS_SCHEMA,
            maxTurns: 5,
            entityType: 'posts',
        });

        let waiting = 0;
        const touchedClips = new Set<number>();
        for (const post of due) {
            const remote = output.posts.find((p) => p.postId === post.postyPostId);
            const late = now - post.scheduledAt.getTime() > GIVE_UP_AFTER_MS;
            if (remote?.state === 'PUBLISHED' && remote.releaseUrl) {
                const url = await this.resolveVideoUrl(post, remote.releaseUrl, new Date(remote.publishAtUtc));
                // Для сабмита нужна ссылка на видео, а не на профиль — ждём, пока найдём (до 25 мин)
                if (!url && !late) {
                    waiting++;
                    continue;
                }
                await this.postRepository.update(post.id, { status: PostStatusEnum.POSTED, url: url || remote.releaseUrl, postedAt: new Date(remote.publishAtUtc) });
                touchedClips.add(post.clipId);
                if (post.crSubmitStatus === CrSubmitStatusEnum.PENDING) await this.contentRewardsSubmitService.enqueue(post.id);
                if (!url) await this.telegramService.notify(`⚠️ Пост клипа #${post.clipId} (${post.platform}) вышел, но ссылку на видео не нашёл — сабмит может не пройти.`);
            } else if (remote?.state === 'ERROR') {
                await this.postRepository.update(post.id, { status: PostStatusEnum.FAILED, lastError: remote.error });
                touchedClips.add(post.clipId);
                await this.telegramService.notify(`🔴 <b>Posty не опубликовал</b> клип #${post.clipId} в ${post.platform}\n<code>${escapeHtml(remote.error || '')}</code>`);
            } else if (late) {
                if (!post.meta?.overdueNotified) {
                    await this.postRepository.update(post.id, { meta: { ...post.meta, overdueNotified: true } });
                    await this.telegramService.notify(`⚠️ Клип #${post.clipId}: Posty так и не опубликовал ${post.platform} за 25 мин после слота`);
                }
            } else {
                waiting++;
            }
        }

        for (const clipId of touchedClips) await this.finishClip(clipId);
        // Кто-то ещё не вышел — одна повторная проверка на всех через 2 мин
        if (waiting) await this.enqueueSync(now + RETRY_MS, `posty-sync-retry-${Math.floor((now + RETRY_MS) / MIN)}`);
        return { checked: due.length, waiting };
    }

    /** Все посты клипа решены → клип POSTED + сводка со ссылками. */
    private async finishClip(clipId: number) {
        const all = await this.postRepository.findByClip(clipId);
        if (!all.every((p) => [PostStatusEnum.POSTED, PostStatusEnum.FAILED, PostStatusEnum.CANCELLED].includes(p.status))) return;
        if (!all.some((p) => p.status === PostStatusEnum.POSTED)) return;
        await this.clipService.markPosted(clipId);
        const links = all.filter((p) => p.url).map((p) => `${p.platform}: ${escapeHtml(p.url)}`).join('\n');
        await this.telegramService.notify(`🚀 Клип #${clipId} вышел\n${links}`, { silent: true });
    }
}
