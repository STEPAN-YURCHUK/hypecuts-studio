import { Module } from '@nestjs/common';
import { PostModule } from '../post/post.module';
import { PostyModule } from '../posty/posty.module';
import { ClipModule } from 'src/modules/clip-manager/clip/clip.module';
import { PublishPlannerService } from './services/publish-planner.service';
import { PublishPlanController } from './controllers/publish-plan.controller';
import { PlaybookModule } from 'src/modules/analytics-manager/playbook/playbook.module';
import { CampaignModule } from 'src/modules/campaign-manager/campaign/campaign.module';

/** Отдельный модуль: планировщику нужен PostyPublishService, а posty — посты; так нет цикла. */
@Module({
    imports: [PostModule, PostyModule, ClipModule, PlaybookModule, CampaignModule],
    controllers: [PublishPlanController],
    providers: [PublishPlannerService],
})
export class PlannerModule {}
