import { Controller, Post } from '@nestjs/common';
import { AnalystService } from '../services/analyst.service';

@Controller('analyst')
export class AnalystController {
    constructor(private readonly analystService: AnalystService) {}

    /** Прогнать Analyst сейчас (не дожидаясь крона раз в 6 ч). */
    @Post('run')
    async run() {
        return await this.analystService.enqueue();
    }
}
