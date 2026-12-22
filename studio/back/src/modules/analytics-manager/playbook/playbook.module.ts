import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { PlaybookEntry } from './models/playbook-entry.model';
import { PlaybookRepository } from './repositories/playbook.repository';
import { PlaybookService } from './services/playbook.service';
import { PlaybookController } from './controllers/playbook.controller';

@Module({
    imports: [SequelizeModule.forFeature([PlaybookEntry])],
    controllers: [PlaybookController],
    providers: [PlaybookRepository, PlaybookService],
    exports: [PlaybookService],
})
export class PlaybookModule {}
