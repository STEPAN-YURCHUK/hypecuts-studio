import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { readdir } from 'fs/promises';
import { basename, join } from 'path';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { CLIP_EVENT, ClipEventPayload } from 'src/shared/events/clip-events.constants';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { PlaybookService } from 'src/modules/analytics-manager/playbook/services/playbook.service';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { ClipRepository } from '../../clip/repositories/clip.repository';
import { ClipRenderService } from '../../clip/services/clip-render.service';
import { Clip } from '../../clip/models/clip.model';
import { ClipStatusEnum } from '../../clip/enums/clip-status.enum';
import { ClipTemplateEnum } from '../../clip/enums/clip-template.enum';
import { EditorJob } from '../types/editor-jobs.type';
import { CampaignDecision } from '../types/campaign-output.type';
import { CAMPAIGN_SPEC_SCHEMA } from '../constants/campaign.constants';
import { CampaignService } from 'src/modules/campaign-manager/campaign/services/campaign.service';
import { Campaign } from 'src/modules/campaign-manager/campaign/models/campaign.model';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const VIDEO_RE = /\.(mp4|mov|mkv|webm|ts)$/i;
const IN_WORK = [
    ClipStatusEnum.FOUND,
    ClipStatusEnum.RENDERED,
    ClipStatusEnum.IN_REVIEW,
    ClipStatusEnum.REJECTED,
    ClipStatusEnum.APPROVED,
    ClipStatusEnum.SCHEDULED,
];

/**
 * Клипы кампаний (Warzone S1, How to God): Editor сам собирает МОНТАЖ из официального футажа —
 * несколько сцен с подписями, хук, CTA (`_work/campaign_clip.py`). Голый кусок трейлера TikTok режет
 * как Unoriginal content (11.11), поэтому длина 15–30 с и минимум 2 сцены.
 *
 *   CAMPAIGN_PREPARE (mech)  обзорные листы футажа (кэш на диске)
 *   CAMPAIGN_DECIDE  (agent) сцены, подписи, хук, подпись к посту по правилам кампании
 *   RENDER_CLIP → EDITOR_CHECK → модерация (общие с клипами стримеров)
 *   CAMPAIGN_REDO    (agent) после ❌ — та же сессия + комментарий
 */
@Injectable()
export class CampaignEditorService implements OnModuleInit {
    private readonly logger = new Logger(CampaignEditorService.name);

    constructor(
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly renderService: RenderService,
        private readonly telegramService: TelegramService,
        private readonly databaseService: DatabaseService,
        private readonly clipRepository: ClipRepository,
        private readonly clipRenderService: ClipRenderService,
        private readonly playbookService: PlaybookService,
        private readonly settingService: SettingService,
        private readonly campaignService: CampaignService,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.CAMPAIGN_PREPARE, (data: EditorJob) => this.prepare(data));
        this.agentJobRegistryService.register(AGENT_JOB.CAMPAIGN_DECIDE, (data: EditorJob, job) => this.decide(data, job));
        this.agentJobRegistryService.register(AGENT_JOB.CAMPAIGN_REDO, (data: EditorJob, job) => this.redo(data, job));
    }

    // ---------------------------------------------------------------- запуск

    /** Каждое утро добираем запас клипов каждой активной кампании. */
    @Cron('30 9 * * *', { name: CRON_TASK.CAMPAIGN_STOCK, timeZone: 'Europe/Kiev' })
    async onSchedule() {
        if (await this.settingService.agentsPaused()) return;
        for (const template of await this.campaignService.findActive()) {
            const inWork = await this.clipRepository.countCampaign(template.key, IN_WORK);
            for (let i = inWork; i < template.stock; i++) await this.produce(template.key);
        }
    }

    async produce(campaignKey: string, idea?: string) {
        const template = await this.campaignService.findByKey(campaignKey);
        if (!template) throw new HttpException('campaign_unknown', HttpStatus.BAD_REQUEST);
        if (!template.active) throw new HttpException('campaign_paused', HttpStatus.CONFLICT);
        const clip = await this.databaseService.withTransaction({}, async (trx) =>
            this.clipRepository.createCampaignCandidate({ campaignKey, idea: idea || null, game: template.game }, trx),
        );
        await this.mechQueueService.enqueue<EditorJob>(MECH_JOB.CAMPAIGN_PREPARE, { clipId: clip.id, revision: 0 }, { jobId: `campaign-prepare-${clip.id}` });
        return clip;
    }

    // ---------------------------------------------------------------- шаги

    private async prepare({ clipId }: EditorJob) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.FOUND) return { skipped: true };
        const template = await this.campaignService.findByKey(clip.campaignKey);
        await this.clipRepository.patchMeta(clip.id, { editorStage: 'analysing' });

        const sources = [];
        for (const file of await this.sourceFiles(template)) {
            const duration = await this.renderService.probeDuration(file);
            // Листы кэшируются на диске — футаж один и тот же для всех клипов кампании
            const sheets = await this.renderService.overviewSheets(file, join('studio/.data/campaign', template.key, basename(file).replace(/\W+/g, '_')), template.overviewFps);
            sources.push({ path: file, duration: Math.floor(duration * 10) / 10, sheets });
        }
        await this.clipRepository.patchMeta(clip.id, { editorStage: 'deciding', campaignSources: sources });
        await this.agentQueueService.enqueue<EditorJob>(AGENT_JOB.CAMPAIGN_DECIDE, { clipId, revision: clip.revision }, { jobId: `campaign-decide-${clipId}-r${clip.revision}`, attempts: 2 });
        return { sources: sources.length };
    }

    private async decide({ clipId, revision }: EditorJob, job: Job<EditorJob>) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.FOUND || clip.revision !== revision) return { skipped: true };
        const run = await this.agentRunnerService.run<CampaignDecision>({
            agent: AgentNameEnum.EDITOR,
            jobId: String(job.id),
            prompt: await this.prompt(clip),
            tools: ['Read'],
            allowedTools: ['Read'],
            jsonSchema: CAMPAIGN_SPEC_SCHEMA,
            maxTurns: 14,
            entityType: 'clip',
            entityId: clip.id,
        });
        return await this.apply(clip, run.output, ClipStatusEnum.FOUND, run.sessionId);
    }

    @OnEvent(CLIP_EVENT.REJECTED)
    async onRejected({ clipId }: ClipEventPayload) {
        const clip = await this.clipRepository.findOne(clipId);
        if (clip?.template !== ClipTemplateEnum.CAMPAIGN || !clip.meta?.campaignSpec) return;
        await this.clipRepository.patchMeta(clip.id, { editorStage: 'redoing' });
        await this.agentQueueService.enqueue<EditorJob>(AGENT_JOB.CAMPAIGN_REDO, { clipId, revision: clip.revision }, { jobId: `campaign-redo-${clipId}-r${clip.revision}`, attempts: 2, priority: 1 });
    }

    private async redo({ clipId, revision }: EditorJob, job: Job<EditorJob>) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.REJECTED || clip.revision !== revision) return { skipped: true };
        const feedback = [
            `TASK redo. The moderator REJECTED revision ${clip.revision} of campaign clip #${clip.id}: "${clip.reviewComment}"`,
            `Your previous version: ${JSON.stringify({ hook1: clip.hook1, hook2: clip.hook2, scenes: clip.meta.campaignSpec?.segments || clip.meta.campaignSpec?.pairs })}`,
            'Make a new version that addresses the comment.',
        ].join('\n');
        let output: CampaignDecision;
        let sessionId = clip.meta?.editorSessionId;
        try {
            if (!sessionId) throw new Error('no session');
            ({ output } = await this.agentRunnerService.run<CampaignDecision>({
                agent: AgentNameEnum.EDITOR, jobId: String(job.id), resumeSessionId: sessionId, prompt: feedback,
                tools: ['Read'], allowedTools: ['Read'], jsonSchema: CAMPAIGN_SPEC_SCHEMA, maxTurns: 10, entityType: 'clip', entityId: clip.id,
            }));
        } catch {
            const run = await this.agentRunnerService.run<CampaignDecision>({
                agent: AgentNameEnum.EDITOR, jobId: String(job.id), prompt: `${await this.prompt(clip)}\n\n${feedback}`,
                tools: ['Read'], allowedTools: ['Read'], jsonSchema: CAMPAIGN_SPEC_SCHEMA, maxTurns: 14, entityType: 'clip', entityId: clip.id,
            });
            output = run.output;
            sessionId = run.sessionId;
        }
        return await this.apply(clip, output, ClipStatusEnum.REJECTED, sessionId);
    }

    // ---------------------------------------------------------------- решение → спецификация рендера

    private async apply(clip: Clip, decision: CampaignDecision, from: ClipStatusEnum, sessionId: string) {
        const template = await this.campaignService.findByKey(clip.campaignKey);
        const sources: { path: string; duration: number }[] = clip.meta.campaignSources || [];
        const byPath = new Map(sources.map((s) => [s.path, s.duration]));

        // Сцены за пределами файлов или чужие файлы — отбрасываем, длины подрезаем
        const scenes = decision.scenes
            .filter((s) => byPath.has(s.src) && (template.layout === 'single' || (s.bottomSrc && byPath.has(s.bottomSrc))))
            .map((s) => {
                const top = byPath.get(s.src);
                const bottom = s.bottomSrc ? byPath.get(s.bottomSrc) : Infinity;
                const start = Math.max(0, Math.min(Number(s.start) || 0, top - 1.5));
                const bottomStart = Math.max(0, Math.min(Number(s.bottomStart) || 0, bottom - 1.5));
                const len = Math.max(1.5, Math.min(Number(s.len) || 3, 8, top - start, bottom - bottomStart));
                return { ...s, start: Math.round(start * 10) / 10, bottomStart: Math.round(bottomStart * 10) / 10, len: Math.round(len * 10) / 10, callout: String(s.callout || '').slice(0, 40) };
            });
        const total = scenes.reduce((n, s) => n + s.len, 0);
        if (scenes.length < 2 || total < template.minSec) {
            throw new Error(`campaign clip #${clip.id}: invalid montage (${scenes.length} scenes, ${total.toFixed(1)} s, need ≥2 and ≥${template.minSec} s)`);
        }

        const spec =
            template.layout === 'single'
                ? {
                      layout: 'single', header: template.header, hook1: decision.hook1, hook2: decision.hook2, tagline: template.tagline,
                      segments: scenes.map((s) => ({ src: s.src, start: s.start, len: s.len, callout: s.callout })),
                      ...(template.cta ? { cta: template.cta } : {}),
                  }
                : {
                      layout: 'split', hook1: decision.hook1, hook2: decision.hook2, tagline: template.tagline, labels: template.labels,
                      pairs: scenes.map((s) => ({ top: { src: s.src, start: s.start }, bottom: { src: s.bottomSrc, start: s.bottomStart }, len: s.len, callout: s.callout })),
                      ...(template.cta ? { cta: template.cta } : {}),
                  };

        const revision = from === ClipStatusEnum.FOUND ? clip.revision : clip.revision + 1;
        const moved = await this.clipRepository.transition(clip.id, {
            from: [from],
            to: ClipStatusEnum.FOUND,
            patch: {
                hook1: decision.hook1.slice(0, 40),
                hook2: decision.hook2.slice(0, 60),
                caption: decision.caption,
                lengthSec: Math.round(total * 10) / 10,
                agentNotes: decision.reason,
                revision,
                filePath: null,
                meta: { ...clip.meta, campaignSpec: spec, editorSessionId: sessionId, editorStage: 'rendering', skipCheck: false },
            },
        });
        if (moved) await this.clipRenderService.enqueue({ id: clip.id, revision });
        return { revision, scenes: scenes.length, total };
    }

    private async prompt(clip: Clip) {
        const template = await this.campaignService.findByKey(clip.campaignKey);
        const others = await this.clipRepository.findCampaignClips(clip.campaignKey, 30);
        const used = others
            .filter((c) => c.id !== clip.id && c.meta?.campaignSpec)
            .map((c) => `#${c.id} "${c.hook1}": ${(c.meta.campaignSpec.segments || c.meta.campaignSpec.pairs || []).map((s) => `${basename(s.src || s.top?.src || '')}@${s.start ?? s.top?.start}`).join(', ')}`);
        const sources: { path: string; duration: number; sheets: string[] }[] = clip.meta.campaignSources || [];

        return [
            `TASK campaign_montage. Build a ${template.minSec}–${template.maxSec} s montage clip #${clip.id} for the paid campaign "${template.title}" (${template.key}).`,
            `Layout: ${template.layout === 'single' ? 'SINGLE — each scene is one shot from a source file, shown big in the centre with our hook panel above and a callout under it' : 'SPLIT — each scene shows a GOOD file on TOP and a matching EVIL file on the BOTTOM at the same time (src = good, bottomSrc = evil)'}.`,
            'Why a montage: TikTok restricts plain cuts of official footage as "Unoriginal content". Pick 3–6 strong, varied shots (2.5–5 s each), not one continuous cut; every scene gets its own short callout that adds information (what is new / what happens), in English.',
            'CAMPAIGN RULES:',
            ...template.rules.map((r) => `- ${r}`),
            '',
            'SOURCE FILES (use these paths exactly; open the overview sheets with Read — each tile is labelled with the second of that file):',
            ...sources.map((s) => `- ${s.path} (${s.duration} s)\n  sheets: ${s.sheets.map((p) => this.renderService.abs(p)).join(', ')}`),
            '',
            used.length ? `ALREADY USED in other clips of this campaign — choose different shots and a different angle/hook:\n${used.join('\n')}` : 'No other clips of this campaign yet.',
            clip.meta?.idea ? `Human hint: ${clip.meta.idea}` : '',
            await this.playbookService.rulesFor('editor'),
            'Hooks: hook1 UPPERCASE punchline (≤ 22 chars), hook2 context (≤ 32 chars). `reason` in Russian for the moderator.',
        ]
            .filter((l) => l !== '')
            .join('\n');
    }

    private async sourceFiles(template: Campaign): Promise<string[]> {
        if (template.sources.files) return template.sources.files.filter((f) => this.renderService.exists(f));
        const dir = template.sources.dir;
        const names = (await readdir(this.renderService.abs(dir))).filter((n) => VIDEO_RE.test(n) && !n.startsWith('.')).sort();
        return names.map((n) => join(dir, n));
    }
}
