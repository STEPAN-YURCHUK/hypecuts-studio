import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Clip } from '../clip/models/clip.model';
import { ClipErrorRepository } from './repositories/clip-error.repository';
import { ClipErrorService } from './services/clip-error.service';

@Module({
    imports: [SequelizeModule.forFeature([Clip])],
    providers: [ClipErrorRepository, ClipErrorService],
    exports: [ClipErrorService],
})
export class ClipErrorModule {}
