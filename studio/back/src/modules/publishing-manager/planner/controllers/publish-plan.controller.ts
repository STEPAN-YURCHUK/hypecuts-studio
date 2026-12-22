import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { PublishPlannerService } from '../services/publish-planner.service';
import { PublishPlanDto } from '../dtos/publish-plan.dto';

@Controller('clips')
export class PublishPlanController {
    constructor(private readonly publishPlannerService: PublishPlannerService) {}

    /** Что можно выбрать при одобрении/переносе: площадки (с правилами кампании) и предложенное время. */
    @Get(':id/publish-options')
    async options(@Param('id', ParseIntPipe) id: number) {
        return await this.publishPlannerService.options(id);
    }

    /** Одобрить с выбранными площадками и временем (без времени — ближайший свободный слот). */
    @Post(':id/approve-plan')
    async approve(@Param('id', ParseIntPipe) id: number, @Body() dto: PublishPlanDto) {
        return await this.publishPlannerService.approveWithPlan(id, dto);
    }

    /** Перенести уже одобренный/запланированный клип: посты в Posty снимаются и ставятся заново. */
    @Post(':id/reschedule')
    async reschedule(@Param('id', ParseIntPipe) id: number, @Body() dto: PublishPlanDto) {
        return await this.publishPlannerService.reschedule(id, dto);
    }
}
