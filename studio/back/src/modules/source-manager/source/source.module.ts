import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Source } from './models/source.model';
import { SourceRepository } from './repositories/source.repository';
import { SourceService } from './services/source.service';
import { SourceFilesService } from './services/source-files.service';
import { SourceController } from './controllers/source.controller';

@Module({
    imports: [SequelizeModule.forFeature([Source])],
    controllers: [SourceController],
    providers: [SourceRepository, SourceService, SourceFilesService],
    // SourceRepository — для scout (тот же source-manager)
    exports: [SourceService, SourceRepository],
})
export class SourceModule {}
