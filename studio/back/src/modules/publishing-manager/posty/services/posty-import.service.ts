import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Job } from 'bull';
import { randomUUID } from 'crypto';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { PostyMcpService } from 'src/infrastructure/claude-cli/services/posty-mcp.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { ClipTemplateEnum } from 'src/modules/clip-manager/clip/enums/clip-template.enum';
import { PostRepository } from '../../post/repositories/post.repository';
import { PostPlatformEnum } from '../../post/enums/post-platform.enum';
import { PostStatusEnum } from '../../post/enums/post-status.enum';
import { CrSubmitStatusEnum } from '../../post/enums/cr-submit-status.enum';
import { POSTY_CHANNELS } from '../../post/constants/publishing.constants';
import { CampaignService } from 'src/modules/campaign-manager/campaign/services/campaign.service';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { PostyStatusService } from './posty-status.service';

type ImportedPost = { postId: string; publishAtUtc: string; platform: string; integration: string; releaseUrl: string | null; preview: string };

const IMPORT_SCHEMA = {
    type: 'object',
    properties: {
        posts: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    postId: { type: 'string' },
                    publishAtUtc: { type: 'string' },
                    platform: { type: 'string' },
                    integration: { type: 'string' },
                    releaseUrl: { type: ['string', 'null'] },
                    preview: { type: 'string' },
                },
                required: ['postId', 'publishAtUtc', 'platform', 'integration', 'releaseUrl', 'preview'],
            },
        },
    },
    required: ['posts'],
};

/**
 * Импорт постов, опубликованных до Studio (вручную через Posty), — чтобы у Analyst сразу была история.
 * Посты одного ролика на разных площадках (то же время и тот же текст) → один клип.
 * Идемпотентно по posty_post_id.
 */
@Injectable()
export class PostyImportService implements OnModuleInit {
    private readonly logger = new Logger(PostyImportService.name);

    constructor(
        private readonly postyMcpService: PostyMcpService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly databaseService: DatabaseService,
        private readonly clipService: ClipService,
        private readonly postRepository: PostRepository,
        private readonly postyStatusService: PostyStatusService,
        private readonly campaignService: CampaignService,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.IMPORT_POSTY_HISTORY, (data: { days: number; scheduled?: boolean }, job) => this.handle(data, job));
    }

    /**
     * scheduled=false — вышедшие посты за `days` дней (история для аналитики);
     * scheduled=true — ЗАПЛАНИРОВАННЫЕ на `days` дней вперёд: Studio сам проверит выход
     * и засабмитит кампанийные в Content Rewards, а планировщик не поставит свои посты рядом.
     */
    async enqueue(days = 30, scheduled = false) {
        const job = await this.agentQueueService.enqueue(AGENT_JOB.IMPORT_POSTY_HISTORY, { days, scheduled }, { attempts: 2 });
        return { jobId: job.id };
    }

    private async handle({ days, scheduled = false }: { days: number; scheduled?: boolean }, job: Job) {
        const from = scheduled ? new Date().toISOString() : new Date(Date.now() - days * 86400_000).toISOString();
        const to = scheduled ? new Date(Date.now() + days * 86400_000).toISOString() : new Date().toISOString();
        const { output } = await this.agentRunnerService.run<{ posts: ImportedPost[] }>({
            agent: AgentNameEnum.PUBLISHER,
            jobId: String(job.id),
            prompt: [
                'TASK import_history.',
                `Call list_posts once with fromUtc "${from}", toUtc "${to}" and state "${scheduled ? 'QUEUE' : 'PUBLISHED'}".`,
                'Return EVERY post exactly as listed: postId, publishAtUtc, platform, integration (channel id), releaseUrl, preview.',
            ].join('\n'),
            ...this.postyMcpService.options(['list_posts']),
            jsonSchema: IMPORT_SCHEMA,
            maxTurns: 5,
        });

        const known = new Set((await this.postRepository.findByPostyIds(output.posts.map((p) => p.postId))).map((p) => p.postyPostId));
        const fresh = output.posts.filter((p) => !known.has(p.postId) && (scheduled || p.releaseUrl));

        // Ролик = одно время + один текст (без #shorts, который добавляется для YouTube)
        const groups = new Map<string, ImportedPost[]>();
        for (const post of fresh) {
            const key = `${post.publishAtUtc}|${post.preview.replace(/#shorts/gi, '').replace(/\s+/g, ' ').slice(0, 40)}`;
            groups.set(key, [...(groups.get(key) || []), post]);
        }

        let clips = 0;
        for (const posts of groups.values()) {
            const first = posts[0];
            // Кампания — по ключевым словам из её настроек (страница «Кампании»)
            const campaign = await this.campaignService.detectByCaption(first.preview);
            const campaignKey = campaign?.key || null;
            const streamer = /credit:\s*joewo|joewo/i.test(first.preview) ? 'JoeWo' : /diazbiffle/i.test(first.preview) ? 'DiazBiffle' : null;
            const postedAt = new Date(first.publishAtUtc);
            const clipId = await this.databaseService.withTransaction({}, async (trx) => {
                const clip = await this.clipService.createImported(
                    {
                        template: campaignKey ? ClipTemplateEnum.CAMPAIGN : ClipTemplateEnum.STREAMER,
                        streamer,
                        campaignKey,
                        hook1: first.preview.split(/[.!?…🎮]/)[0].slice(0, 40),
                        caption: first.preview,
                        postedAt,
                        status: scheduled ? ClipStatusEnum.SCHEDULED : ClipStatusEnum.POSTED,
                    },
                    trx,
                );
                await this.postRepository.createImported(
                    posts.map((p) => ({
                        clipId: clip.id,
                        platform: this.platform(p),
                        channelId: p.integration,
                        scheduledAt: postedAt,
                        postedAt: scheduled ? null : postedAt,
                        status: scheduled ? PostStatusEnum.SCHEDULED : PostStatusEnum.POSTED,
                        idempotencyKey: randomUUID(),
                        postyPostId: p.postId,
                        url: p.releaseUrl,
                        caption: p.preview,
                        crCampaignId: campaign?.crCampaignId || null,
                        // Вышедшие: сабмиты делались руками — статус узнаем из Content Rewards при сборе статистики.
                        // Запланированные кампанийные: сабмитит Studio сам после выхода.
                        crSubmitStatus: scheduled && campaignKey ? CrSubmitStatusEnum.PENDING : CrSubmitStatusEnum.NOT_REQUIRED,
                        meta: { imported: true, ...(scheduled ? { importedScheduled: true } : {}) },
                    })),
                    trx,
                );
                return clip.id;
            });
            if (scheduled) {
                // Через 3 мин после слота агент узнает у Posty, вышел ли пост, и запустит сабмит
                await this.postyStatusService.enqueueCheck(clipId, postedAt, 'schedule');
            }
            clips++;
        }
        this.logger.log(`imported ${fresh.length} ${scheduled ? 'scheduled' : 'published'} posts as ${clips} clips`);
        return { posts: fresh.length, clips };
    }

    private platform(post: ImportedPost): PostPlatformEnum {
        if (post.integration === POSTY_CHANNELS.TIKTOK || /tiktok/i.test(post.platform)) return PostPlatformEnum.TIKTOK;
        if (post.integration === POSTY_CHANNELS.YOUTUBE || /youtube/i.test(post.platform)) return PostPlatformEnum.YOUTUBE;
        return PostPlatformEnum.INSTAGRAM;
    }
}
