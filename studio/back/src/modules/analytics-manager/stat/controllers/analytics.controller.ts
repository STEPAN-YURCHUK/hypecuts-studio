import { Controller, DefaultValuePipe, Get, ParseIntPipe, Post, Query } from '@nestjs/common';
import { AnalyticsService } from '../services/analytics.service';
import { StatCollectorService } from '../services/stat-collector.service';

@Controller('analytics')
export class AnalyticsController {
    constructor(
        private readonly analyticsService: AnalyticsService,
        private readonly statCollectorService: StatCollectorService,
    ) {}

    @Get('overview')
    async overview(@Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number) {
        return await this.analyticsService.overview(Math.min(90, Math.max(1, days)));
    }

    @Get('posts')
    async posts(@Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number) {
        return await this.analyticsService.rows(Math.min(90, Math.max(1, days)));
    }

    /** Собрать статистику сейчас (не дожидаясь крона раз в 3 ч). */
    @Post('collect')
    async collect() {
        return await this.statCollectorService.enqueue(true);
    }
}
