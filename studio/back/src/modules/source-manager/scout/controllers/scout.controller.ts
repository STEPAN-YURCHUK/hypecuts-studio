import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ScoutService } from '../services/scout.service';
import { RunScoutDto } from '../dtos/run-scout.dto';
import { RunScoutInput } from '../types/run-scout-input.type';

@Controller('scout')
export class ScoutController {
    constructor(private readonly scoutService: ScoutService) {}

    @Post('run')
    async run(@Body() dto: RunScoutDto) {
        const input = { ...dto } satisfies RunScoutInput;
        if (input.url) await this.scoutService.assertLink(input.url);
        return await this.scoutService.start(input, 'manual');
    }

    @Get('runs')
    async runs() {
        return await this.scoutService.findRecent();
    }

    /** Лента запуска: шаги Scout и по каждому моменту — клип и запуски Editor. */
    @Get('runs/:id/trace')
    async trace(@Param('id', ParseIntPipe) id: number) {
        return await this.scoutService.trace(id);
    }

    /** VOD с кривой чата по минутам — для графиков на странице «Источники». */
    @Get('vods')
    async vods() {
        return await this.scoutService.findVods();
    }
}
