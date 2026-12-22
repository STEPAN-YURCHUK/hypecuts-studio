import { Process, Processor, OnQueueFailed } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bull';
import { MECH_CONCURRENCY, MECH_QUEUE } from '../constants/mech-queue.constants';
import { MechJobRegistryService } from '../services/mech-job-registry.service';

@Processor(MECH_QUEUE)
@Injectable()
export class MechProcessor {
    private readonly logger = new Logger(MechProcessor.name);

    constructor(private readonly mechJobRegistryService: MechJobRegistryService) {}

    @Process({ name: '*', concurrency: MECH_CONCURRENCY })
    async handle(job: Job) {
        const handler = this.mechJobRegistryService.get(job.name);
        if (!handler) {
            throw new Error(`no handler for mech job "${job.name}"`);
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
