import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Stat } from './models/stat.model';
import { StatRepository } from './repositories/stat.repository';
import { StatCollectorService } from './services/stat-collector.service';
import { AnalyticsService } from './services/analytics.service';
import { AnalyticsController } from './controllers/analytics.controller';
import { PostModule } from 'src/modules/publishing-manager/post/post.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { YtdlpModule } from 'src/infrastructure/ytdlp/ytdlp.module';
import { ContentRewardsBrowserModule } from 'src/infrastructure/content-rewards-browser/content-rewards-browser.module';

@Module({
    imports: [SequelizeModule.forFeature([Stat]), PostModule, MechQueueModule, YtdlpModule, ContentRewardsBrowserModule],
    controllers: [AnalyticsController],
    providers: [StatRepository, StatCollectorService, AnalyticsService],
    exports: [AnalyticsService],
})
export class StatModule {}
