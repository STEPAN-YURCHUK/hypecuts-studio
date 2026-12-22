import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PostRepository } from '../../post/repositories/post.repository';
import { ContentRewardsSubmitService } from './content-rewards-submit.service';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

/**
 * Догон сабмитов: на старте бэка и раз в минуту. Всё, что PENDING и ещё в окне, — в очередь
 * (jobId `cr-submit-<id>` не даст поставить дважды); вышло из окна — MISSED + уведомление.
 * Ловит и краш бэка, и потерянную джобу, и пост, о выходе которого узнали с опозданием.
 */
@Injectable()
export class CrCatchUpService implements OnApplicationBootstrap {
    private readonly logger = new Logger(CrCatchUpService.name);
    private running = false;

    constructor(
        private readonly postRepository: PostRepository,
        private readonly contentRewardsSubmitService: ContentRewardsSubmitService,
    ) {}

    async onApplicationBootstrap() {
        await this.catchUp();
    }

    @Cron(CronExpression.EVERY_MINUTE, { name: CRON_TASK.CR_CATCH_UP })
    async catchUp() {
        if (this.running) return;
        this.running = true;
        try {
            const posts = await this.postRepository.findPendingCrSubmits();
            for (const post of posts) {
                if (Date.now() > this.contentRewardsSubmitService.deadline(post).getTime()) {
                    await this.contentRewardsSubmitService.markMissed(post);
                } else {
                    await this.contentRewardsSubmitService.enqueue(post.id);
                }
            }
        } catch (error) {
            this.logger.error(`catch-up failed: ${error.message}`);
        } finally {
            this.running = false;
        }
    }
}
