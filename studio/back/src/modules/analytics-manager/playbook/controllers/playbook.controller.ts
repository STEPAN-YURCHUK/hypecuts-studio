import { Controller, Get } from '@nestjs/common';
import { PlaybookService } from '../services/playbook.service';

@Controller('playbook')
export class PlaybookController {
    constructor(private readonly playbookService: PlaybookService) {}

    @Get()
    async entries() {
        return await this.playbookService.entries();
    }
}
