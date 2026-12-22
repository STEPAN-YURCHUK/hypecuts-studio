import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Clip } from './models/clip.model';
import { ClipRepository } from './repositories/clip.repository';
import { ClipService } from './services/clip.service';
import { ClipRenderService } from './services/clip-render.service';
import { ClipModerationService } from './services/clip-moderation.service';
import { ClipController } from './controllers/clip.controller';
import { ClipErrorModule } from '../clip-error/clip-error.module';
import { SourceModule } from 'src/modules/source-manager/source/source.module';
import { RenderModule } from 'src/infrastructure/render/render.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { DesignModule } from '../design/design.module';

@Module({
    imports: [SequelizeModule.forFeature([Clip]), ClipErrorModule, SourceModule, RenderModule, MechQueueModule, DesignModule],
    controllers: [ClipController],
    providers: [ClipRepository, ClipService, ClipRenderService, ClipModerationService],
    exports: [ClipService, ClipRenderService, ClipRepository, ClipModerationService],
})
export class ClipModule {}
