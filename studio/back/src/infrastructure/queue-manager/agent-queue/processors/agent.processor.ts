import { Process, Processor, OnQueueFailed } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bull';
import { AGENT_QUEUE } from '../constants/agent-queue.constants';
import { AgentJobRegistryService } from '../services/agent-job-registry.service';

@Processor(AGENT_QUEUE)
@Injectable()
export class AgentProcessor {
    private readonly logger = new Logger(AgentProcessor.name);

    constructor(private readonly agentJobRegistryService: AgentJobRegistryService) {}

    @Process({ name: '*', concurrency: 1 })
    async handle(job: Job) {
        const handler = this.agentJobRegistryService.get(job.name);
        if (!handler) {
            throw new Error(`no handler for agent job "${job.name}"`);
        }
        this.logger.log(`▶ ${job.name} #${job.id} (attempt ${job.attemptsMade + 1})`);
        return await handler(job.data, job);
    }

    @OnQueueFailed()
    onFailed(job: Job, error: Error) {
        const final = job.attemptsMade >= (job.opts.attempts || 1);
        this.logger.error(`✖ ${job.name} #${job.id} ${final ? 'FAILED (final)' : 'will retry'}: ${error.message}`);
    }
}
