import { Injectable, OnModuleInit } from '@nestjs/common';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { AgentRunnerService } from './agent-runner.service';
import { PostyMcpService } from 'src/infrastructure/claude-cli/services/posty-mcp.service';
import { AgentNameEnum } from '../enums/agent-name.enum';

/** Проверка всей цепочки очередь → claude -p → agent_runs, плюс видимость Posty. */
@Injectable()
export class AgentPingService implements OnModuleInit {
    constructor(
        private readonly postyMcpService: PostyMcpService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.PING, (_data, job) => this.ping(String(job.id)));
    }

    async enqueue() {
        const job = await this.agentQueueService.enqueue(AGENT_JOB.PING, {}, { attempts: 1 });
        return { jobId: job.id };
    }

    private async ping(jobId: string) {
        return await this.agentRunnerService.run({
            agent: AgentNameEnum.PUBLISHER,
            useAgentFile: false,
            jobId,
            prompt: 'Health check. Call posty list_integrations and report how many channels are connected and not disabled.',
            ...this.postyMcpService.options(['list_integrations']),
            jsonSchema: {
                type: 'object',
                properties: { ok: { type: 'boolean' }, channels: { type: 'integer' } },
                required: ['ok', 'channels'],
            },
            maxTurns: 6,
        });
    }
}
