import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { ScoutRun } from './models/scout-run.model';
import { ScoutRunRepository } from './repositories/scout-run.repository';
import { ScoutService } from './services/scout.service';
import { ScoutController } from './controllers/scout.controller';
import { SourceModule } from '../source/source.module';
import { ClipModule } from 'src/modules/clip-manager/clip/clip.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { TwitchModule } from 'src/infrastructure/twitch/twitch.module';
import { PlaybookModule } from 'src/modules/analytics-manager/playbook/playbook.module';
import { RenderModule } from 'src/infrastructure/render/render.module';
import { YoutubeModule } from 'src/infrastructure/youtube/youtube.module';
import { ScoutTargetModule } from '../scout-target/scout-target.module';
import { DesignModule } from 'src/modules/clip-manager/design/design.module';

@Module({
    imports: [SequelizeModule.forFeature([ScoutRun]), SourceModule, ClipModule, AgentRunModule, MechQueueModule, TwitchModule, PlaybookModule, RenderModule, YoutubeModule, ScoutTargetModule, DesignModule],
    controllers: [ScoutController],
    providers: [ScoutRunRepository, ScoutService],
    exports: [ScoutService],
})
export class ScoutModule {}
