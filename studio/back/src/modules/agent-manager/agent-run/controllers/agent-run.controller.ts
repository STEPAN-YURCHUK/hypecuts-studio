import { Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { AgentRunService } from '../services/agent-run.service';
import { AgentPingService } from '../services/agent-ping.service';
import { AgentStatsService } from '../services/agent-stats.service';
import { FindAllAgentRunsDto } from '../dtos/find-all-agent-runs.dto';
import { FindAllAgentRunsInput } from '../types/find-all-agent-runs-input.type';

@Controller('agent-runs')
export class AgentRunController {
    constructor(
        private readonly agentRunService: AgentRunService,
        private readonly agentPingService: AgentPingService,
        private readonly agentStatsService: AgentStatsService,
    ) {}

    @Get()
    async findAll(@Query() dto: FindAllAgentRunsDto) {
        return await this.agentRunService.findAll({
            agent: dto.agent,
            status: dto.status,
            model: dto.model,
            limit: dto.limit,
            offset: dto.offset,
        } satisfies FindAllAgentRunsInput);
    }

    /** Карточки агентов + лимиты подписки. Объявлен до :id. */
    @Get('stats')
    async stats() {
        return await this.agentStatsService.stats();
    }

    /** Обновить лимиты подписки: микрозапуск через общую очередь. */
    @Post('usage-probe')
    async usageProbe() {
        return await this.agentStatsService.probe();
    }

    @Get(':id')
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return await this.agentRunService.findOne(id);
    }

    @Post('ping')
    async ping() {
        return await this.agentPingService.enqueue();
    }
}
