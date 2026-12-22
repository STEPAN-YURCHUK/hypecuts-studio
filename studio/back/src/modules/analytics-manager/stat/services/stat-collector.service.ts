import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { YtdlpService } from 'src/infrastructure/ytdlp/services/ytdlp.service';
import { ContentRewardsBrowserService } from 'src/infrastructure/content-rewards-browser/services/content-rewards-browser.service';
import { CrSubmission } from 'src/infrastructure/content-rewards-browser/types/cr-submission.type';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { PostRepository } from 'src/modules/publishing-manager/post/repositories/post.repository';
import { CrSubmitStatusEnum } from 'src/modules/publishing-manager/post/enums/cr-submit-status.enum';
import { StatRepository } from '../repositories/stat.repository';
import { postUrlKey } from '../utils/post-url-key.util';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const HOUR = 3600_000;

/**
 * Снимки метрик вышедших постов (последние 30 дней): yt-dlp по ссылке + Content Rewards
 * (просмотры Instagram и заработок есть только там). Чаще для свежих постов:
 * < 2 дней — раз в 3 ч, < 7 дней — раз в 12 ч, дальше — раз в сутки.
 */
@Injectable()
export class StatCollectorService implements OnModuleInit {
    private readonly logger = new Logger(StatCollectorService.name);

    constructor(
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly ytdlpService: YtdlpService,
        private readonly contentRewardsBrowserService: ContentRewardsBrowserService,
        private readonly telegramService: TelegramService,
        private readonly postRepository: PostRepository,
        private readonly statRepository: StatRepository,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.STATS_COLLECT, (data: { force?: boolean }) => this.collect(Boolean(data?.force)));
    }

    @Cron('15 */3 * * *', { name: CRON_TASK.STATS })
    async onSchedule() {
        await this.enqueue(false);
    }

    async enqueue(force: boolean) {
        const slot = new Date().toISOString().slice(0, 13);
        const job = await this.mechQueueService.enqueue(MECH_JOB.STATS_COLLECT, { force }, { jobId: force ? `stats-force-${Date.now()}` : `stats-${slot}`, attempts: 2 });
        return { jobId: job.id };
    }

    private async collect(force: boolean) {
        const posts = await this.postRepository.findPostedSince(new Date(Date.now() - 30 * 24 * HOUR));
        const last = await this.statRepository.lastCaptured(posts.map((p) => p.id));

        let cr: Map<string, CrSubmission> = new Map();
        try {
            const submissions = await this.contentRewardsBrowserService.fetchSubmissions();
            cr = new Map(submissions.map((s) => [postUrlKey(s.postUrl), s]));
        } catch (error) {
            this.logger.warn(`content rewards stats unavailable: ${error.message}`);
            if (/session expired/.test(error.message)) {
                await this.telegramService.notify('🔑 Content Rewards разлогинил — статистика IG и заработок не собираются. <code>npm run browser:login</code>');
            }
        }

        // Instagram: просмотры Reels видны только под входом — одним заходом на все IG-посты
        let ig = new Map<string, { views: number | null; likes: number | null; comments: number | null }>();
        const igCodes = posts
            .filter((p) => p.platform === 'INSTAGRAM')
            .map((p) => /instagram\.com\/(?:reel|reels|p)\/([\w-]+)/.exec(p.url || '')?.[1])
            .filter(Boolean);
        try {
            ig = await this.contentRewardsBrowserService.instagramMetrics(igCodes);
        } catch (error) {
            this.logger.warn(`instagram stats unavailable: ${error.message}`);
        }

        let captured = 0;
        let failed = 0;
        for (const post of posts) {
            const ageMs = Date.now() - post.postedAt.getTime();
            const every = ageMs < 48 * HOUR ? 3 * HOUR : ageMs < 7 * 24 * HOUR ? 12 * HOUR : 24 * HOUR;
            const lastAt = last.get(post.id);
            if (!force && lastAt && Date.now() - lastAt.getTime() < every - 10 * 60_000) continue;

            let ytdlp = null;
            try {
                ytdlp = await this.ytdlpService.metrics(post.url);
            } catch (error) {
                this.logger.warn(`post #${post.id} yt-dlp: ${error.message}`);
            }
            const sub = cr.get(postUrlKey(post.url));
            const igCode = /instagram\.com\/(?:reel|reels|p)\/([\w-]+)/.exec(post.url || '')?.[1];
            const igm = igCode ? ig.get(igCode) : undefined;
            if (igm) {
                // Данные из-под входа точнее публичных: подменяем ими yt-dlp
                ytdlp = { views: igm.views, likes: igm.likes ?? ytdlp?.likes ?? null, comments: igm.comments ?? ytdlp?.comments ?? null, shares: ytdlp?.shares ?? null };
            }
            if (!ytdlp && !sub) {
                failed++;
                continue;
            }
            // Просмотры не узнали (IG без входа / сбой) — не затираем прошлый известный снимок «?», ждём следующий сбор
            if (ytdlp?.views == null && !sub && lastAt) {
                failed++;
                continue;
            }

            // Просмотры — максимум из источников (IG views без входа есть только у CR)
            const views = Math.max(ytdlp?.views ?? 0, sub?.views ?? 0);
            const estimatedCents = sub && sub.rateCents && Math.floor((views * sub.rateCents) / 1000) >= sub.minPayoutCents ? Math.floor((views * sub.rateCents) / 1000) : 0;
            await this.statRepository.create({
                postId: post.id,
                capturedAt: new Date(),
                views,
                likes: Math.max(ytdlp?.likes ?? 0, sub?.likes ?? 0),
                comments: Math.max(ytdlp?.comments ?? 0, sub?.comments ?? 0),
                shares: Math.max(ytdlp?.shares ?? 0, sub?.shares ?? 0),
                earningsCents: sub ? sub.paidCents || estimatedCents : 0,
                raw: {
                    ytdlp,
                    cr: sub ? { id: sub.id, status: sub.status, reviewStatus: sub.reviewStatus, views: sub.views, paidCents: sub.paidCents, estimatedCents } : null,
                    viewsKnown: ytdlp?.views != null || Boolean(sub),
                },
            });
            // Импортированные посты: факт сабмита узнаём из CR
            if (sub && post.crSubmitStatus === CrSubmitStatusEnum.NOT_REQUIRED && post.crCampaignId) {
                await this.postRepository.update(post.id, { crSubmitStatus: CrSubmitStatusEnum.SUBMITTED });
            }
            captured++;
        }
        this.logger.log(`stats: ${captured} captured, ${failed} failed, ${posts.length} posts`);
        return { captured, failed, posts: posts.length };
    }
}
