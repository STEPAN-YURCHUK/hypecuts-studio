import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Job, Queue } from 'bull';
import { MECH_QUEUE, MechJobName } from '../constants/mech-queue.constants';
import { EnqueueMechJobOptions } from '../types/enqueue-mech-job-options.type';

@Injectable()
export class MechQueueService {
    constructor(@InjectQueue(MECH_QUEUE) private readonly mechQueue: Queue) {}

    async enqueue<T>(name: MechJobName, data: T, options: EnqueueMechJobOptions = {}) {
        return await this.mechQueue.add(name, data, {
            jobId: options.jobId,
            delay: options.delayMs,
            attempts: options.attempts,
            ...(options.backoffMs ? { backoff: { type: 'fixed', delay: options.backoffMs } } : {}),
            priority: options.priority,
        });
    }

    async pending() {
        const jobs = await this.mechQueue.getJobs(['active', 'waiting', 'delayed']);
        return await Promise.all(
            jobs.filter(Boolean).map(async (job) => ({
                id: String(job.id),
                name: job.name,
                state: await job.getState(),
                runAt: new Date(job.timestamp + (job.opts.delay || 0)),
                processedOn: job.processedOn ? new Date(job.processedOn) : null,
                data: job.data,
            })),
        );
    }

    /** Для страницы «Задачи»: живые джобы с данными + последние упавшие. */
    async jobs(failedLimit = 15) {
        const [live, failed] = await Promise.all([
            this.mechQueue.getJobs(['active', 'waiting', 'delayed']),
            this.mechQueue.getJobs(['failed'], 0, failedLimit - 1),
        ]);
        const map = async (job: Job, state?: string) => ({
            id: String(job.id),
            name: job.name,
            state: state || (await job.getState()),
            data: job.data,
            runAt: new Date(job.timestamp + (job.opts.delay || 0)),
            createdAt: new Date(job.timestamp),
            processedOn: job.processedOn ? new Date(job.processedOn) : null,
            finishedOn: job.finishedOn ? new Date(job.finishedOn) : null,
            attemptsMade: job.attemptsMade,
            attempts: job.opts.attempts || 1,
            failedReason: job.failedReason || null,
        });
        return [...(await Promise.all(live.filter(Boolean).map((j) => map(j)))), ...(await Promise.all(failed.filter(Boolean).map((j) => map(j, 'failed'))))];
    }

    async counts() {
        return await this.mechQueue.getJobCounts();
    }
}
