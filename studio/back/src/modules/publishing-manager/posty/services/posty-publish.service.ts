import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bull';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { PostyUploadService } from 'src/infrastructure/posty-upload/services/posty-upload.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { getPublishingConfig } from 'src/config/publishing.config';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { PostyMcpService } from 'src/infrastructure/claude-cli/services/posty-mcp.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { PostRepository } from '../../post/repositories/post.repository';
import { Post } from '../../post/models/post.model';
import { PostStatusEnum } from '../../post/enums/post-status.enum';
import { PostPlatformEnum } from '../../post/enums/post-platform.enum';
import { PublishingConfig } from '../../post/types/publishing-config.type';
import { POSTY_RATE_LIMIT } from '../../post/constants/publishing.constants';
import { toPostyHtml } from '../../post/utils/post-content.util';
import { PostyStatusService } from './posty-status.service';
import { PublishClipJob } from '../types/publish-clip-job.type';
import { CreatePostsOutput, UploadLinkOutput } from '../types/posty-agent-output.type';
import {
    CREATE_POSTS_SCHEMA,
    MEDIA_PLACEHOLDER,
    UPLOAD_LINK_REUSE_MS,
    UPLOAD_LINK_SCHEMA,
} from '../constants/posty-agent.constants';

/**
 * PUBLISH_CLIP (очередь agent): заливает файл клипа в Posty и создаёт по посту на площадку.
 * Posty доступен только через MCP-коннектор, поэтому вызовы делает агент publisher,
 * а всё решаемое кодом (payload, настройки площадок, загрузка файла) — здесь.
 *
 * Идемпотентность: idempotencyKey поста стабилен (Posty отдаёт первый результат 24 ч),
 * путь медиа и ссылка на загрузку пишутся в clip.meta — повтор не грузит файл заново.
 */
@Injectable()
export class PostyPublishService implements OnModuleInit {
    private readonly logger = new Logger(PostyPublishService.name);
    private readonly config: PublishingConfig;

    constructor(
        private readonly postyMcpService: PostyMcpService,
        private readonly configService: ConfigService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly databaseService: DatabaseService,
        private readonly postyUploadService: PostyUploadService,
        private readonly telegramService: TelegramService,
        private readonly clipService: ClipService,
        private readonly postRepository: PostRepository,
        private readonly postyStatusService: PostyStatusService,
    ) {
        this.config = getPublishingConfig(configService);
    }

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.PUBLISH_CLIP, (data: PublishClipJob, job) => this.handle(data, job));
    }

    async enqueue(clipId: number, slot: Date) {
        await this.agentQueueService.enqueue<PublishClipJob>(
            AGENT_JOB.PUBLISH_CLIP,
            { clipId },
            { jobId: `publish-${clipId}-${slot.getTime()}`, attempts: 4, backoffMs: 3 * 60_000, priority: 2, replaceFinished: true },
        );
    }

    private async handle({ clipId }: PublishClipJob, job: Job<PublishClipJob>) {
        const clip = await this.clipService.findOneRaw(clipId);
        const pending = (await this.postRepository.findByClip(clipId)).filter((p) =>
            [PostStatusEnum.PLANNED, PostStatusEnum.UPLOADING].includes(p.status),
        );
        if (!clip || !pending.length) return { skipped: true };

        if (this.config.mode === 'schedule' && pending.some((p) => p.scheduledAt.getTime() < Date.now() + 5 * 60_000)) {
            return await this.releaseBurntSlot(clip);
        }

        try {
            await this.waitForRateLimit(pending.length);
            const mediaPath = clip.meta?.postyMediaPath || null;
            const uploadLinkId = mediaPath ? null : await this.ensureUploaded(clip);
            const output = await this.createPosts(clip, pending, mediaPath, uploadLinkId, String(job.id));

            if (!clip.meta?.postyMediaPath && output.mediaPath) {
                await this.clipService.patchMeta(clip.id, { postyMediaPath: output.mediaPath });
            }

            const failed: string[] = [];
            for (const post of pending) {
                const result = output.results.find((r) => r.ref === post.id);
                if (result?.postyPostId) {
                    await this.postRepository.update(post.id, {
                        status: PostStatusEnum.SCHEDULED,
                        postyPostId: result.postyPostId,
                        postyCreatedAt: new Date(),
                        lastError: null,
                        meta: { ...post.meta, draft: this.config.mode === 'draft' },
                    });
                } else {
                    failed.push(`${post.platform}: ${result?.error || 'no result'}`);
                    await this.postRepository.update(post.id, { lastError: result?.error || 'no result from agent' });
                }
            }
            if (failed.length) {
                throw new Error(`posty create_post failed: ${failed.join('; ')}`);
            }

            await this.postyStatusService.enqueueCheck(clip.id, pending[0].scheduledAt, this.config.mode);
            return { scheduled: pending.length };
        } catch (error) {
            const final = job.attemptsMade + 1 >= (job.opts.attempts || 1);
            if (final) {
                for (const post of pending) {
                    await this.postRepository.update(post.id, { status: PostStatusEnum.FAILED, lastError: String(error.message).slice(0, 2000) });
                }
                await this.telegramService.notify(
                    `🔴 <b>Не удалось залить клип #${clip.id} в Posty</b>\n<code>${escapeHtml(String(error.message).slice(0, 500))}</code>`,
                );
            }
            throw error;
        }
    }

    /** Ссылка на загрузку + файл на неё. Ссылку храним в meta: повтор после краша не грузит дважды. */
    private async ensureUploaded(clip: Clip): Promise<string> {
        const saved = clip.meta?.postyUpload;
        if (saved?.uploadedAt && Date.now() - new Date(saved.createdAt).getTime() < UPLOAD_LINK_REUSE_MS) {
            return saved.uploadLinkId;
        }

        const { output } = await this.agentRunnerService.run<UploadLinkOutput>({
            agent: AgentNameEnum.PUBLISHER,
            prompt: 'TASK upload_link. Call create_upload_link once and return its uploadLinkId and url.',
            ...this.postyMcpService.options(['create_upload_link']),
            jsonSchema: UPLOAD_LINK_SCHEMA,
            maxTurns: 5,
            entityType: 'clip',
            entityId: clip.id,
        });

        const createdAt = new Date();
        await this.clipService.patchMeta(clip.id, { postyUpload: { ...output, createdAt } });
        await this.postyUploadService.upload(output.url, this.clipService.abs(clip.filePath));
        await this.clipService.patchMeta(clip.id, { postyUpload: { ...output, createdAt, uploadedAt: new Date() } });
        return output.uploadLinkId;
    }

    private async createPosts(
        clip: Clip,
        posts: Post[],
        mediaPath: string | null,
        uploadLinkId: string | null,
        jobId: string,
    ): Promise<CreatePostsOutput> {
        const calls = posts.map((post) => ({
            ref: post.id,
            idempotencyKey: post.idempotencyKey,
            socialPost: [
                {
                    integrationId: post.channelId,
                    date: post.scheduledAt.toISOString(),
                    type: this.config.mode === 'draft' ? 'draft' : 'schedule',
                    shortLink: false,
                    postsAndComments: [{ content: toPostyHtml(post.caption), attachments: [mediaPath || MEDIA_PLACEHOLDER] }],
                    settings: this.settings(post, clip),
                },
            ],
        }));

        const mediaStep = mediaPath
            ? `The media is already uploaded: ${mediaPath}. Do not call list_upload_link_files.`
            : `Call list_upload_link_files with uploadLinkId "${uploadLinkId}". Take the "path" of the video file named "${clip.filePath.split('/').pop()}" and use it everywhere instead of ${MEDIA_PLACEHOLDER}.`;

        const { output } = await this.agentRunnerService.run<CreatePostsOutput>({
            agent: AgentNameEnum.PUBLISHER,
            jobId,
            prompt: [
                'TASK create_posts.',
                mediaStep,
                'Then for EACH item of CALLS call create_post once with exactly its idempotencyKey and socialPost (do not change any field, do not call preview_post).',
                'Return mediaPath and, per item, ref + the created postId (or the error text).',
                '',
                'CALLS:',
                JSON.stringify(calls, null, 1),
            ].join('\n'),
            ...this.postyMcpService.options(['list_upload_link_files', 'create_post']),
            jsonSchema: CREATE_POSTS_SCHEMA,
            maxTurns: 12,
            entityType: 'clip',
            entityId: clip.id,
        });
        return output;
    }

    /** Настройки площадок — правила из CLAUDE.md. */
    private settings(post: Post, clip: Clip) {
        const isCampaign = Boolean(clip.campaignKey);
        switch (post.platform) {
            case PostPlatformEnum.TIKTOK:
                return [
                    { key: 'content_posting_method', value: 'DIRECT_POST' },
                    { key: 'privacy_level', value: 'PUBLIC_TO_EVERYONE' },
                    { key: 'duet', value: true },
                    { key: 'stitch', value: true },
                    { key: 'comment', value: true },
                    { key: 'autoAddMusic', value: 'no' },
                    { key: 'brand_organic_toggle', value: false },
                    { key: 'brand_content_toggle', value: isCampaign },
                ];
            case PostPlatformEnum.INSTAGRAM:
                return [{ key: 'post_type', value: 'post' }];
            case PostPlatformEnum.YOUTUBE:
                return [
                    { key: 'title', value: post.meta?.youtubeTitle || clip.hook1 },
                    { key: 'type', value: 'public' },
                    { key: 'selfDeclaredMadeForKids', value: 'no' },
                    { key: 'containsSyntheticMedia', value: 'no' },
                ];
        }
    }

    /** Лимит Posty ~19–20 записей за 5 минут: ждём, пока окно освободится (очередь всё равно последовательная). */
    private async waitForRateLimit(records: number) {
        for (let i = 0; i < 12; i++) {
            const used = await this.postRepository.countPostyCreatedSince(new Date(Date.now() - POSTY_RATE_LIMIT.windowMs));
            if (used + records <= POSTY_RATE_LIMIT.records) return;
            await new Promise((r) => setTimeout(r, 30_000));
        }
    }

    /** Слот сгорел, пока клип ждал очереди — освобождаем его, планировщик даст новый. */
    private async releaseBurntSlot(clip: Clip) {
        await this.databaseService.withTransaction({}, async (trx) => {
            await this.postRepository.destroyPlanned(clip.id, trx);
            const left = (await this.postRepository.findByClip(clip.id, trx)).filter((p) => p.status !== PostStatusEnum.CANCELLED);
            if (!left.length) await this.clipService.returnToApproved(clip.id, trx);
        });
        await this.telegramService.notify(`⏭ Слот клипа #${clip.id} сгорел до заливки — переставлю на следующий`, { silent: true });
        return { released: true };
    }
}
