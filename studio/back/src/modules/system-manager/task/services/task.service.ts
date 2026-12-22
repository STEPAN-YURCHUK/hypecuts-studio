import { Injectable } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { PostRepository } from 'src/modules/publishing-manager/post/repositories/post.repository';
import { Post } from 'src/modules/publishing-manager/post/models/post.model';
import { CrSubmitStatusEnum } from 'src/modules/publishing-manager/post/enums/cr-submit-status.enum';
import { CRON_TASK_LABEL, JOB_LABEL } from '../constants/task.constants';

const CR_WINDOW_MS = 30 * 60_000;
/** Насколько вперёд искать ближайшую публикацию. */
const UPCOMING_DAYS = 7;
const FAILED_DAYS = 3;

/**
 * Всё отложенное в одном месте: что выполняется, что ждёт в очередях, ближайшие
 * ближайшая публикация, сабмиты Content Rewards в работе, расписание кронов и недавние падения.
 */
@Injectable()
export class TaskService {
    constructor(
        private readonly schedulerRegistry: SchedulerRegistry,
        private readonly agentQueueService: AgentQueueService,
        private readonly mechQueueService: MechQueueService,
        private readonly postRepository: PostRepository,
    ) {}

    async overview() {
        const now = Date.now();
        const [agentJobs, mechJobs, upcoming, pendingCr] = await Promise.all([
            this.agentQueueService.jobs(),
            this.mechQueueService.jobs(),
            this.postRepository.findUpcoming(new Date(now + UPCOMING_DAYS * 86400_000)),
            this.postRepository.findPendingCrSubmits(),
        ]);

        const jobs = [...agentJobs.map((j) => ({ ...j, queue: 'agent' })), ...mechJobs.map((j) => ({ ...j, queue: 'mech' }))].map((j) => ({
            id: j.id,
            queue: j.queue,
            name: j.name,
            label: JOB_LABEL[j.name] || j.name,
            state: j.state,
            ref: this.ref(j.data),
            runAt: j.runAt,
            createdAt: j.createdAt,
            processedOn: j.processedOn,
            finishedOn: j.finishedOn,
            attemptsMade: j.attemptsMade,
            attempts: j.attempts,
            failedReason: j.failedReason,
        }));

        const crons = [...this.schedulerRegistry.getCronJobs().entries()]
            .filter(([name]) => CRON_TASK_LABEL[name])
            .map(([name, job]) => ({
                name,
                ...CRON_TASK_LABEL[name],
                cron: String(job.cronTime.source),
                nextRunAt: job.nextDate().toJSDate(),
                lastRunAt: job.lastDate() || null,
            }))
            .sort((a, b) => +a.nextRunAt - +b.nextRunAt);

        return {
            running: jobs.filter((j) => j.state === 'active'),
            queued: jobs.filter((j) => j.state === 'waiting' || j.state === 'delayed').sort((a, b) => +new Date(a.runAt) - +new Date(b.runAt)),
            failed: jobs
                .filter((j) => j.state === 'failed' && +(j.finishedOn || 0) > now - FAILED_DAYS * 86400_000)
                .sort((a, b) => +(b.finishedOn || 0) - +(a.finishedOn || 0))
                .slice(0, 15),
            nextPublication: this.next(upcoming),
            crSubmits: pendingCr.map((p) => ({
                id: p.id,
                clipId: p.clipId,
                platform: p.platform,
                url: p.url,
                postedAt: p.postedAt,
                deadline: new Date(+p.postedAt + CR_WINDOW_MS),
                lastError: p.lastError,
            })),
            crons,
        };
    }

    /** Ближайшая ещё не вышедшая публикация (все площадки клипа в этом слоте). Сам список — в «Календаре». */
    private next(posts: Post[]) {
        const first = posts.find((p) => +p.scheduledAt >= Date.now()) || posts[0];
        if (!first) return null;
        const same = posts.filter((p) => p.clipId === first.clipId && +p.scheduledAt === +first.scheduledAt);
        return {
            clipId: first.clipId,
            scheduledAt: first.scheduledAt,
            platforms: same.map((p) => p.platform),
            hook: first.clip?.hook1 || null,
            label: first.clip?.campaignKey || first.clip?.streamer || null,
            crSubmit: same.some((p) => p.crSubmitStatus === CrSubmitStatusEnum.PENDING),
        };
    }

    /** К чему относится джоба — по её данным. */
    private ref(data: Record<string, unknown> | null) {
        if (!data || typeof data !== 'object') return null;
        for (const [key, kind] of [
            ['clipId', 'clip'],
            ['postId', 'post'],
            ['candidateId', 'candidate'],
            ['incidentId', 'incident'],
            ['questionId', 'question'],
            ['campaignKey', 'campaign'],
        ] as const) {
            if (data[key] != null) return { kind, id: String(data[key]) };
        }
        return null;
    }
}
