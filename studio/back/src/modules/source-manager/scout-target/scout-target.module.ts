import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { TwitchModule } from 'src/infrastructure/twitch/twitch.module';
import { YoutubeModule } from 'src/infrastructure/youtube/youtube.module';
import { ScoutTarget } from './models/scout-target.model';
import { ScoutTargetRepository } from './repositories/scout-target.repository';
import { ScoutTargetService } from './services/scout-target.service';
import { ScoutTargetController } from './controllers/scout-target.controller';

/** Источники Scout (стримеры и игры) — страница «Источники». */
@Module({
    imports: [SequelizeModule.forFeature([ScoutTarget]), TwitchModule, YoutubeModule],
    controllers: [ScoutTargetController],
    providers: [ScoutTargetRepository, ScoutTargetService],
    exports: [ScoutTargetService],
})
export class ScoutTargetModule {}
