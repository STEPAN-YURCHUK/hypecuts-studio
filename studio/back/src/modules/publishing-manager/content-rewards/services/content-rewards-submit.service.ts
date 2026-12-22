import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Job } from 'bull';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { PostRepository } from '../../post/repositories/post.repository';
import { Post } from '../../post/models/post.model';
import { CrSubmitStatusEnum } from '../../post/enums/cr-submit-status.enum';
import { CR_SUBMIT_WINDOW_MS } from '../../post/constants/post.constants';
import { CrSubmitJob } from '../types/cr-submit-job.type';
import { ContentRewardsBrowserService } from 'src/infrastructure/content-rewards-browser/services/content-rewards-browser.service';

/**
 * Сабмит ссылки на пост в кампанию Content Rewards (очередь mech).
 * Окно 30 мин проверяется и при постановке (catch-up), и при выполнении: джоба,
 * дождавшаяся своей очереди слишком поздно, не сабмитит, а помечает MISSED.
 */
@Injectable()
export class ContentRewardsSubmitService implements OnModuleInit {
    private readonly logger = new Logger(ContentRewardsSubmitService.name);

    constructor(
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly telegramService: TelegramService,
        private readonly postRepository: PostRepository,
        private readonly contentRewardsBrowserService: ContentRewardsBrowserService,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.CR_SUBMIT, (data: CrSubmitJob, job) => this.handle(data, job));
    }

    deadline(post: Pick<Post, 'postedAt'>) {
        return new Date(post.postedAt.getTime() + CR_SUBMIT_WINDOW_MS);
    }

    async enqueue(postId: number) {
        await this.mechQueueService.enqueue<CrSubmitJob>(
            MECH_JOB.CR_SUBMIT,
            { postId },
            // Окно короткое: ретраи частые, и сабмит идёт раньше рендеров
            { jobId: `cr-submit-${postId}`, priority: 1, attempts: 4, backoffMs: 60_000 },
        );
    }

    async markMissed(post: Post) {
        const moved = await this.postRepository.transitionCr(post.id, {
            from: [CrSubmitStatusEnum.PENDING],
            to: CrSubmitStatusEnum.MISSED,
        });
        if (moved) {
            await this.telegramService.notify(
                `⏰ <b>Сабмит пропущен</b>: пост #${post.id} (${post.platform}) вышел ${post.postedAt.toISOString()}, окно 30 мин закрылось.\n${escapeHtml(post.url || '')}`,
            );
        }
    }

    private async handle(data: CrSubmitJob, job: Job<CrSubmitJob>) {
        const post = await this.postRepository.findOne(data.postId);
        if (!post || post.crSubmitStatus !== CrSubmitStatusEnum.PENDING) {
            return { skipped: true };
        }
        if (Date.now() > this.deadline(post).getTime()) {
            await this.markMissed(post);
            return { missed: true };
        }

        try {
            await this.submit(post);
            await this.postRepository.transitionCr(post.id, {
                from: [CrSubmitStatusEnum.PENDING],
                to: CrSubmitStatusEnum.SUBMITTED,
                patch: { crSubmittedAt: new Date(), lastError: null },
            });
            await this.telegramService.notify(`📨 Сабмит в Content Rewards: пост #${post.id} (${post.platform})`, { silent: true });
            return { submitted: true };
        } catch (error) {
            const message = String(error.message);
            // Уже засабмичен (руками) — цель достигнута, не ошибка
            if (/already submitted/i.test(message)) {
                await this.postRepository.transitionCr(post.id, {
                    from: [CrSubmitStatusEnum.PENDING],
                    to: CrSubmitStatusEnum.SUBMITTED,
                    patch: { crSubmittedAt: new Date(), lastError: 'already submitted (manually?)' },
                });
                return { submitted: 'already' };
            }
            // CR сам сказал, что пост вне окна («Posted 23 h ago…») — ретраи бессмысленны
            if (/rejected link: .*ago\./i.test(message)) {
                await this.postRepository.update(post.id, { lastError: message.slice(0, 2000) });
                await this.markMissed(post);
                return { missed: true, reason: message };
            }
            // Сессия протухла — ждать 4 попытки нельзя, окно 30 мин
            if (/session expired/i.test(message) && job.attemptsMade === 0) {
                await this.telegramService.notify(
                    `🔑 <b>Content Rewards разлогинил</b>. Запусти <code>npm run browser:login</code> в studio/back, пока не закрылось окно сабмита поста #${post.id}.`,
                );
            }
            const final = job.attemptsMade + 1 >= (job.opts.attempts || 1);
            if (final) {
                await this.postRepository.transitionCr(post.id, {
                    from: [CrSubmitStatusEnum.PENDING],
                    to: CrSubmitStatusEnum.FAILED,
                    patch: { lastError: String(error.message).slice(0, 2000) },
                });
                await this.telegramService.notify(
                    `🔴 <b>Сабмит не удался</b>: пост #${post.id} (${post.platform}), до дедлайна ${this.deadline(post).toISOString()}. Засабмить руками!\n${escapeHtml(post.url || '')}\n<code>${escapeHtml(String(error.message).slice(0, 400))}</code>`,
                );
            }
            throw error;
        }
    }

    private async submit(post: Post): Promise<void> {
        if (!post.url || !post.crCampaignId) {
            throw new Error(`post #${post.id} has no url or campaign`);
        }
        const result = await this.contentRewardsBrowserService.submit(post.crCampaignId, post.url);
        await this.postRepository.update(post.id, { meta: { ...post.meta, crSubmit: result } });
    }
}
