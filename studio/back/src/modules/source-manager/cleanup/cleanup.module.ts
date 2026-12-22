import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Source } from '../source/models/source.model';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { CleanupService } from './services/cleanup.service';

@Module({
    imports: [SequelizeModule.forFeature([Source, Clip])],
    providers: [CleanupService],
})
export class CleanupModule {}
