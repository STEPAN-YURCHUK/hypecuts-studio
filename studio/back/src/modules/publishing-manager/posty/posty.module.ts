import { Module } from '@nestjs/common';
import { PostModule } from '../post/post.module';
import { ContentRewardsModule } from '../content-rewards/content-rewards.module';
import { ClipModule } from 'src/modules/clip-manager/clip/clip.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { PostyUploadModule } from 'src/infrastructure/posty-upload/posty-upload.module';
import { YtdlpModule } from 'src/infrastructure/ytdlp/ytdlp.module';
import { CampaignModule } from 'src/modules/campaign-manager/campaign/campaign.module';
import { PostyPublishService } from './services/posty-publish.service';
import { PostyStatusService } from './services/posty-status.service';
import { PostyImportService } from './services/posty-import.service';
import { PostyController } from './controllers/posty.controller';
import { ClipLifecycleController } from './controllers/clip-lifecycle.controller';
import { ClipLifecycleService } from './services/clip-lifecycle.service';

@Module({
    imports: [PostModule, ContentRewardsModule, ClipModule, AgentRunModule, PostyUploadModule, YtdlpModule, CampaignModule],
    controllers: [PostyController, ClipLifecycleController],
    providers: [PostyPublishService, PostyStatusService, PostyImportService, ClipLifecycleService],
    exports: [PostyPublishService, PostyImportService, ClipLifecycleService],
})
export class PostyModule {}
