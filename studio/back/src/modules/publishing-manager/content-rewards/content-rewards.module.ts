import { Module } from '@nestjs/common';
import { PostModule } from '../post/post.module';
import { ContentRewardsBrowserModule } from 'src/infrastructure/content-rewards-browser/content-rewards-browser.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { ContentRewardsSubmitService } from './services/content-rewards-submit.service';
import { CrCatchUpService } from './services/cr-catch-up.service';

@Module({
    imports: [PostModule, MechQueueModule, ContentRewardsBrowserModule],
    providers: [ContentRewardsSubmitService, CrCatchUpService],
    exports: [ContentRewardsSubmitService],
})
export class ContentRewardsModule {}
