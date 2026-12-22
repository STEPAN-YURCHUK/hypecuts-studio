import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Job } from 'bull';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CLIP_EVENT } from 'src/shared/events/clip-events.constants';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { PostyMcpService } from 'src/infrastructure/claude-cli/services/posty-mcp.service';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { PostRepository } from '../../post/repositories/post.repository';
import { PostStatusEnum } from '../../post/enums/post-status.enum';

type Then = 'review' | 'delete' | 'reschedule';
type CancelJob = { clipId: number; then: Then };

const CANCEL_SCHEMA = {
    type: 'object',
    properties: {
        results: {
            type: 'array',
            items: {
                type: 'object',
                properties: { postId: { type: 'string' }, deleted: { type: 'boolean' }, error: { type: ['string', 'null'] } },
                required: ['postId', 'deleted', 'error'],
            },
        },
    },
    required: ['results'],
};

/** Клип уже где-то вышел — опубликованное Studio не трогает. */
const PUBLISHED = [PostStatusEnum.POSTED];
/** Массовое снятие упирается в лимит Posty — до 4 заходов с паузой, которую просит Posty. */
const POSTY_CANCEL_ATTEMPTS = 4;
const POSTY_CANCEL_DEFAULT_WAIT_SEC = 200;
const NOT_DELETABLE = [ClipStatusEnum.POSTED, ClipStatusEnum.MEASURED];

/**
 * Снять клип с расписания (→ обратно на модерацию) или удалить его совсем.
 * Посты, уже созданные в Posty, удаляются там через агента (delete_post, только этот канал);
 * пока идёт удаление — clip.meta.unscheduling. Опубликованное не трогаем никогда.
 */
@Injectable()
export class ClipLifecycleService implements OnModuleInit {
    private readonly logger = new Logger(ClipLifecycleService.name);

    constructor(
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly postyMcpService: PostyMcpService,
        private readonly databaseService: DatabaseService,
        private readonly telegramService: TelegramService,
        private readonly clipService: ClipService,
        private readonly postRepository: PostRepository,
        private readonly eventEmitter: EventEmitter2,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.POSTY_CANCEL, (data: CancelJob, job) => this.cancelInPosty(data, job));
    }

    async unschedule(clipId: number) {
        const clip = await this.clipService.findOneRaw(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        if (![ClipStatusEnum.SCHEDULED, ClipStatusEnum.APPROVED].includes(clip.status)) {
            throw new HttpException(`clip_wrong_status:${clip.status}`, HttpStatus.CONFLICT);
        }
        return await this.start(clipId, 'review');
    }

    /** Перенос: посты в Posty снимаются, клип → «одобрен», планировщик ставит его по meta.platforms / meta.publishAt. */
    async reschedule(clipId: number) {
        return await this.start(clipId, 'reschedule');
    }

    async remove(clipId: number) {
        const clip = await this.clipService.findOneRaw(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        if (NOT_DELETABLE.includes(clip.status)) throw new HttpException('clip_posted_cannot_delete', HttpStatus.CONFLICT);
        return await this.start(clipId, 'delete');
    }

    private async start(clipId: number, then: Then) {
        const posts = await this.postRepository.findByClip(clipId);
        if (posts.some((p) => PUBLISHED.includes(p.status))) {
            throw new HttpException('clip_already_posted', HttpStatus.CONFLICT);
        }
        const inPosty = posts.filter((p) => p.postyPostId && [PostStatusEnum.SCHEDULED, PostStatusEnum.UPLOADING].includes(p.status));

        // То, чего в Posty нет (в плане / упало), отменяем сразу
        await this.databaseService.withTransaction({}, async (trx) => this.postRepository.cancelUnpublished(clipId, trx));

        if (!inPosty.length) {
            await this.finish(clipId, then);
            return { done: true, then };
        }
        await this.clipService.patchMeta(clipId, { unscheduling: then });
        await this.agentQueueService.enqueue<CancelJob>(AGENT_JOB.POSTY_CANCEL, { clipId, then }, { jobId: `posty-cancel-${clipId}-${Date.now()}`, attempts: 2, priority: 1 });
        return { pending: true, then, postsInPosty: inPosty.length };
    }

    private async cancelInPosty({ clipId, then }: CancelJob, job: Job<CancelJob>) {
        const posts = (await this.postRepository.findByClip(clipId)).filter(
            (p) => p.postyPostId && [PostStatusEnum.SCHEDULED, PostStatusEnum.UPLOADING].includes(p.status),
        );
        if (!posts.length) {
            await this.finish(clipId, then);
            return { done: true };
        }

        // Лимит Posty (~20 записей / 5 мин) при массовом снятии — ждём, сколько он просит, и добиваем оставшиеся
        let left = posts;
        let failed: string[] = [];
        for (let attempt = 0; attempt < POSTY_CANCEL_ATTEMPTS && left.length; attempt++) {
            const results = await this.deleteInPosty(clipId, left, String(job.id));
            failed = [];
            const limited: typeof left = [];
            let waitSec = 0;
            for (const post of left) {
                const r = results.find((x) => x.postId === post.postyPostId);
                const error = r?.error || '';
                // «не найден» — значит, в Posty его уже нет: для нас это тоже отменён
                if (r?.deleted || /not found|не найден/i.test(error)) {
                    await this.postRepository.update(post.id, { status: PostStatusEnum.CANCELLED, lastError: 'cancelled by human' });
                } else if (/rate limit|too many/i.test(error)) {
                    limited.push(post);
                    waitSec = Math.max(waitSec, Number(/wait (\d+)/i.exec(error)?.[1]) || POSTY_CANCEL_DEFAULT_WAIT_SEC);
                    failed.push(`${post.platform}: ${error}`);
                } else {
                    failed.push(`${post.platform}: ${error || 'нет ответа'}`);
                }
            }
            // Ошибка не про лимит — повтор не поможет
            if (!limited.length || limited.length !== failed.length) break;
            left = limited;
            if (attempt + 1 < POSTY_CANCEL_ATTEMPTS) {
                this.logger.warn(`clip #${clipId}: Posty rate limit, wait ${waitSec}s`);
                await new Promise((r) => setTimeout(r, (waitSec + 15) * 1000));
            }
        }

        if (failed.length) {
            // Что-то осталось в Posty — клип не трогаем, чтобы база не врала о расписании
            await this.clipService.patchMeta(clipId, { unscheduling: null });
            await this.telegramService.notify(
                `⚠️ <b>Не смог снять клип #${clipId}</b> из Posty:\n<code>${escapeHtml(failed.join('\n'))}</code>\nПроверь в Posty вручную — возможно, пост уже вышел.`,
            );
            return { failed };
        }

        await this.finish(clipId, then);
        return { done: true };
    }

    private async deleteInPosty(clipId: number, posts: { postyPostId: string | null }[], jobId: string) {
        const { output } = await this.agentRunnerService.run<{ results: { postId: string; deleted: boolean; error: string | null }[] }>({
            agent: AgentNameEnum.PUBLISHER,
            jobId,
            prompt: [
                'TASK cancel_posts. The human removed this clip from the schedule.',
                `For EACH postId call delete_post once with allChannels false: ${posts.map((p) => p.postyPostId).join(', ')}.`,
                'Do not delete anything else. If Posty answers with a rate limit, do not retry — return that error text as is.',
                'Return per postId: deleted true/false and the error text (null if none).',
            ].join('\n'),
            ...this.postyMcpService.options(['delete_post']),
            jsonSchema: CANCEL_SCHEMA,
            maxTurns: 8,
            entityType: 'clip',
            entityId: clipId,
        });
        return output.results;
    }

    private async finish(clipId: number, then: Then) {
        if (then === 'reschedule') {
            await this.databaseService.withTransaction({}, async (trx) => this.clipService.returnToApproved(clipId, trx));
            await this.clipService.patchMeta(clipId, { unscheduling: null });
            await this.eventEmitter.emitAsync(CLIP_EVENT.APPROVED, { clipId });
            this.logger.log(`clip #${clipId} unscheduled → rescheduling`);
            return;
        }
        if (then === 'delete') {
            await this.clipService.deleteWithFiles(clipId);
            this.logger.log(`clip #${clipId} deleted`);
        } else {
            await this.clipService.returnToReview(clipId);
            this.logger.log(`clip #${clipId} unscheduled → review`);
        }
    }
}
