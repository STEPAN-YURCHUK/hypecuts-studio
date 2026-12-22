import { Controller, Post } from '@nestjs/common';
import { BackupService } from '../services/backup.service';

@Controller('backup')
export class BackupController {
    constructor(private readonly backupService: BackupService) {}

    /** Сделать бэкап сейчас. */
    @Post()
    async run() {
        return await this.backupService.run();
    }
}
