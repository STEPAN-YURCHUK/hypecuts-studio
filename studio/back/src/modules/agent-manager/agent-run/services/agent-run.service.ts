import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AgentRunRepository } from '../repositories/agent-run.repository';
import { FindAllAgentRunsInput } from '../types/find-all-agent-runs-input.type';
import { FindAllAgentRunsData } from '../types/find-all-agent-runs-data.type';

@Injectable()
export class AgentRunService {
    constructor(private readonly agentRunRepository: AgentRunRepository) {}

    async findAll(input: FindAllAgentRunsInput) {
        const { rows, count } = await this.agentRunRepository.findAll({
            agent: input.agent,
            status: input.status,
            model: input.model,
            limit: input.limit,
            offset: input.offset,
        } satisfies FindAllAgentRunsData);
        return { items: rows, total: count, counts: await this.agentRunRepository.statusCounts(input.agent) };
    }

    async findOne(id: number) {
        const agentRun = await this.agentRunRepository.findOne(id);
        if (!agentRun) {
            throw new HttpException('agent_run_not_found', HttpStatus.NOT_FOUND);
        }
        return agentRun;
    }
}
