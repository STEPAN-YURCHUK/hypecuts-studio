import { Controller, DefaultValuePipe, ParseBoolPipe, ParseIntPipe, Post, Query } from '@nestjs/common';
import { PostyImportService } from '../services/posty-import.service';

@Controller('posty')
export class PostyController {
    constructor(private readonly postyImportService: PostyImportService) {}

    /** Подтянуть в базу посты, опубликованные до Studio (для аналитики). Повтор безопасен. */
    @Post('import-history')
    async importHistory(
        @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
        @Query('scheduled', new DefaultValuePipe(false), ParseBoolPipe) scheduled: boolean,
    ) {
        return await this.postyImportService.enqueue(Math.min(90, Math.max(1, days)), scheduled);
    }
}
