import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Job, Queue } from 'bull';
import { AGENT_QUEUE, AgentJobName } from '../constants/agent-queue.constants';
import { EnqueueAgentJobOptions } from '../types/enqueue-agent-job-options.type';

@Injectable()
export class AgentQueueService {
    constructor(@InjectQueue(AGENT_QUEUE) private readonly agentQueue: Queue) {}

    async enqueue<T>(name: AgentJobName, data: T, options: EnqueueAgentJobOptions = {}) {
        if (options.replaceFinished && options.jobId) {
            const old = await this.agentQueue.getJob(options.jobId);
            if (old && ['completed', 'failed'].includes(await old.getState())) await old.remove();
        }
        return await this.agentQueue.add(name, data, {
            jobId: options.jobId,
            delay: options.delayMs,
            attempts: options.attempts,
            ...(options.backoffMs ? { backoff: { type: 'fixed', delay: options.backoffMs } } : {}),
            priority: options.priority,
        });
    }

    /** Джобы в очереди (идёт / ждёт / отложена) — с именем, чтобы разложить по агентам. */
    async pending() {
        const jobs = await this.agentQueue.getJobs(['active', 'waiting', 'delayed']);
        return await Promise.all(
            jobs.filter(Boolean).map(async (job) => ({
                id: String(job.id),
                name: job.name,
                state: await job.getState(),
                runAt: new Date(job.timestamp + (job.opts.delay || 0)),
                attemptsMade: job.attemptsMade,
                processedOn: job.processedOn ? new Date(job.processedOn) : null,
            })),
        );
    }

    /** Для страницы «Задачи»: живые джобы с данными + последние упавшие. */
    async jobs(failedLimit = 15) {
        const [live, failed] = await Promise.all([
            this.agentQueue.getJobs(['active', 'waiting', 'delayed']),
            this.agentQueue.getJobs(['failed'], 0, failedLimit - 1),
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
        return await this.agentQueue.getJobCounts();
    }
}
