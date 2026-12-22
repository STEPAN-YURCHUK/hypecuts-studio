import { Module } from '@nestjs/common';
import { PostModule } from './post/post.module';
import { ContentRewardsModule } from './content-rewards/content-rewards.module';
import { PostyModule } from './posty/posty.module';
import { PlannerModule } from './planner/planner.module';

@Module({
    imports: [PostModule, ContentRewardsModule, PostyModule, PlannerModule],
})
export class PublishingManagerModule {}
