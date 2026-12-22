import { Controller, Get } from '@nestjs/common';
import { SourceFilesService } from '../services/source-files.service';

@Controller('sources')
export class SourceController {
    constructor(private readonly sourceFilesService: SourceFilesService) {}

    /** Свежие сверху. */
    @Get('files')
    async files() {
        return await this.sourceFilesService.list();
    }
}
