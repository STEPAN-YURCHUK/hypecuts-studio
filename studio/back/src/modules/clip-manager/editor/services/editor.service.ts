import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Job } from 'bull';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { CLIP_EVENT, ClipEventPayload } from 'src/shared/events/clip-events.constants';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { ClipRepository } from '../../clip/repositories/clip.repository';
import { ClipRenderService } from '../../clip/services/clip-render.service';
import { ClipModerationService } from '../../clip/services/clip-moderation.service';
import { Clip } from '../../clip/models/clip.model';
import { ClipStatusEnum } from '../../clip/enums/clip-status.enum';
import { ClipTemplateEnum } from '../../clip/enums/clip-template.enum';
import { EditorJob } from '../types/editor-jobs.type';
import { EditorAnalysis } from '../types/editor-analysis.type';
import { EditorCheck, EditorDecision, EditorParamsFix } from '../types/editor-output.type';
import { PlaybookService } from 'src/modules/analytics-manager/playbook/services/playbook.service';
import { clampToWindow } from '../utils/clamp-window.util';
import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import {
    EDITOR_AUTO_FIX_MAX_SHIFT_SEC, CHECK_SCHEMA, DECISION_SCHEMA, EDITOR_DIR, EDITOR_MAX_AUTO_FIXES, HOOK_EXAMPLES } from '../constants/editor.constants';

/**
 * Editor: кандидат (FOUND + окно исходника) → готовый клип на модерации.
 *
 *   EDITOR_PREPARE (mech)  транскрипт, громкость, листы кадров окна
 *   EDITOR_DECIDE  (agent) момент, хук, подпись, kill_times — или «в мусор»
 *   RENDER_CLIP    (mech)  утверждённый шаблон
 *   EDITOR_CHECK   (agent) QA кадров готового клипа; одна автоправка, дальше — человеку
 *   EDITOR_REDO    (agent) после ❌: продолжает ту же сессию Claude с комментарием модератора
 *
 * Каждый шаг идемпотентен по (clipId, revision): устаревшие джобы пропускаются.
 */
@Injectable()
export class EditorService implements OnModuleInit {
    private readonly logger = new Logger(EditorService.name);

    constructor(
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly renderService: RenderService,
        private readonly telegramService: TelegramService,
        private readonly clipRepository: ClipRepository,
        private readonly clipRenderService: ClipRenderService,
        private readonly clipModerationService: ClipModerationService,
        private readonly playbookService: PlaybookService,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.EDITOR_PREPARE, (data: EditorJob) => this.prepare(data));
        this.agentJobRegistryService.register(AGENT_JOB.EDITOR_DECIDE, (data: EditorJob, job) => this.decide(data, job));
        this.agentJobRegistryService.register(AGENT_JOB.EDITOR_CHECK, (data: EditorJob, job) => this.check(data, job));
        this.agentJobRegistryService.register(AGENT_JOB.EDITOR_REDO, (data: EditorJob, job) => this.redo(data, job));
    }

    // ---------------------------------------------------------------- события

    @OnEvent(CLIP_EVENT.CANDIDATE_CREATED)
    async onCandidate({ clipId }: ClipEventPayload) {
        await this.mechQueueService.enqueue<EditorJob>(MECH_JOB.EDITOR_PREPARE, { clipId, revision: 0 }, { jobId: `editor-prepare-${clipId}` });
    }

    @OnEvent(CLIP_EVENT.RENDERED)
    async onRendered({ clipId }: ClipEventPayload) {
        const clip = await this.clipRepository.findOne(clipId);
        // Ручные клипы и ручная правка хука идут сразу на модерацию (ClipModerationService)
        if (!clip?.meta?.editor || clip.meta.skipCheck) return;
        await this.agentQueueService.enqueue<EditorJob>(
            AGENT_JOB.EDITOR_CHECK,
            { clipId, revision: clip.revision },
            { jobId: `editor-check-${clipId}-r${clip.revision}`, attempts: 2 },
        );
    }

    @OnEvent(CLIP_EVENT.REJECTED)
    async onRejected({ clipId }: ClipEventPayload) {
        const clip = await this.clipRepository.findOne(clipId);
        // Клипы кампаний переделывает CampaignEditorService
        if (!clip?.meta?.editor || clip.template === ClipTemplateEnum.CAMPAIGN) return;
        await this.stage(clip.id, 'redoing');
        await this.agentQueueService.enqueue<EditorJob>(
            AGENT_JOB.EDITOR_REDO,
            { clipId, revision: clip.revision },
            // Переделка по просьбе человека важнее планового Scout
            { jobId: `editor-redo-${clipId}-r${clip.revision}`, attempts: 2, priority: 1 },
        );
    }

    // ---------------------------------------------------------------- шаги

    private async prepare({ clipId }: EditorJob) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.FOUND || !clip.meta?.candidate) return { skipped: true };

        const { windowStart, windowLength } = clip.meta.candidate;
        const dir = this.workDir(clip.id);
        const analysisPath = join(dir, 'analysis.json');
        const sourcePath = (await clip.$get('source'))?.localPath;

        // Повтор после краша: готовый анализ не пересчитываем
        if (!existsSync(this.renderService.abs(analysisPath))) {
            await this.stage(clip.id, 'analysing');
            await this.renderService.analyzeWindow(sourcePath, windowStart, windowLength, analysisPath);
        }
        const sheets = await this.renderService.contactSheets(sourcePath, windowStart, windowLength, join(dir, 'sheets'));
        await this.clipRepository.patchMeta(clip.id, { editorStage: 'deciding', analysisPath, sheets });

        await this.agentQueueService.enqueue<EditorJob>(
            AGENT_JOB.EDITOR_DECIDE,
            { clipId, revision: clip.revision },
            { jobId: `editor-decide-${clipId}-r${clip.revision}`, attempts: 2 },
        );
        return { sheets: sheets.length };
    }

    private async decide({ clipId, revision }: EditorJob, job: Job<EditorJob>) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.FOUND || clip.revision !== revision) return { skipped: true };

        const prompt = await this.decidePrompt(clip);
        const run = await this.agentRunnerService.run<EditorDecision>({
            agent: AgentNameEnum.EDITOR,
            jobId: String(job.id),
            prompt,
            tools: ['Read'],
            allowedTools: ['Read'],
            jsonSchema: DECISION_SCHEMA,
            maxTurns: 12,
            entityType: 'clip',
            entityId: clip.id,
        });
        return await this.applyDecision(clip, run.output, ClipStatusEnum.FOUND, run.sessionId);
    }

    private async check({ clipId, revision }: EditorJob, job: Job<EditorJob>) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.RENDERED || clip.revision !== revision) return { skipped: true };
        await this.stage(clip.id, 'checking');

        const duration = clip.meta?.render?.durationSec || clip.lengthSec;
        const isCampaign = clip.template === ClipTemplateEnum.CAMPAIGN;
        const sheet = await this.renderService.clipSheet(clip.filePath, duration, join(this.workDir(clip.id), `check_r${clip.revision}.jpg`));

        const { output } = await this.agentRunnerService.run<EditorCheck>({
            agent: AgentNameEnum.EDITOR,
            jobId: String(job.id),
            prompt: isCampaign
                ? [
                      'TASK check (CAMPAIGN montage — there is NO webcam and NO streamer in this template, ignore those checks).',
                      `Rendered campaign clip #${clip.id} (${clip.campaignKey}) revision ${clip.revision}: ${Math.round(duration)} s, 1080x1920.`,
                      `Hooks: "${clip.hook1}" / "${clip.hook2}". Scenes: ${JSON.stringify(clip.meta?.campaignSpec?.segments || clip.meta?.campaignSpec?.pairs)}.`,
                      `Open the QA sheet (8 frames across the clip, labels = clip seconds): ${this.renderService.abs(sheet)}`,
                      'Check: hook panel and callouts readable and inside the safe zone, no rating cards / black / logo-only frames, the montage looks like several different shots (not one continuous cut), CTA visible at the end if present.',
                      'Return fix = null always (campaign montages are re-cut only by the human). Put problems in issues.',
                  ].join('\n')
                : [
                'TASK check.',
                `Rendered clip #${clip.id} revision ${clip.revision}: ${Math.round(duration)} s, 1080x1920.`,
                clip.designId && clip.meta?.layout && !clip.meta.layout.cam
                    ? 'This clip uses a design WITHOUT a webcam frame (the streamer has no facecam) — do not flag a missing webcam.'
                    : '',
                `Hooks: "${clip.hook1}" / "${clip.hook2}". Kill times: ${JSON.stringify(clip.killTimes)}.`,
                `Window used: source ${clip.startSec}s – ${clip.startSec + clip.lengthSec}s.`,
                clip.reviewComment
                    ? `The MODERATOR asked for this version: "${clip.reviewComment}". The window and hooks follow their request — do NOT propose a different window or hooks; only check the frames and report problems in issues (fix only to trim a black/broken first or last second, max ${EDITOR_AUTO_FIX_MAX_SHIFT_SEC} s).`
                    : `fix may only move start/end by up to ${EDITOR_AUTO_FIX_MAX_SHIFT_SEC} s (trim black/loading frames, an unfinished word); for anything bigger return fix null and describe it in issues.`,
                'Look specially at the FIRST frames: black frame, missing gameplay or a black webcam at 0–1 s is an issue.',
                'Speech inside the clip (clip seconds) — a fix must not cut words, and hook1 quoting the streamer must stay audible in the clip:',
                await this.clipTranscript(clip),
                `Open the QA sheet (8 frames across the clip, labels = clip seconds): ${this.renderService.abs(sheet)}`,
                'Check it against the QA list in your instructions and answer.',
            ].join('\n'),
            tools: ['Read'],
            allowedTools: ['Read'],
            model: AGENT_MODEL.EDITOR_CHECK,
            jsonSchema: CHECK_SCHEMA,
            maxTurns: 6,
            entityType: 'clip',
            entityId: clip.id,
        });

        // Автоправка — только мелкая и только если человек ещё не вмешивался: после ❌ с комментарием
        // окно/хук выбраны по его просьбе, проверка их не трогает (раньше она возвращала старое окно)
        const autoFixes = clip.meta?.autoFixes || 0;
        const humanAsked = Boolean(clip.reviewComment);
        const fix = output.fix && Object.keys(output.fix).length ? output.fix : null;
        const smallFix =
            fix &&
            Math.abs((fix.startSec ?? clip.startSec) - clip.startSec) <= EDITOR_AUTO_FIX_MAX_SHIFT_SEC &&
            Math.abs((fix.startSec ?? clip.startSec) + (fix.lengthSec ?? clip.lengthSec) - (clip.startSec + clip.lengthSec)) <= EDITOR_AUTO_FIX_MAX_SHIFT_SEC &&
            !(humanAsked && (fix.hook1 || fix.hook2));
        if (!isCampaign && !output.ok && smallFix && autoFixes < EDITOR_MAX_AUTO_FIXES) {
            const fixed = await this.applyFix(clip, fix, output.issues, autoFixes + 1);
            if (fixed) return { autoFixed: output.issues };
        }
        if (fix && !smallFix) output.issues = [...output.issues, `предлагал другое окно/хук (${JSON.stringify(fix)}) — не применил, решать тебе`];

        const qaNote = output.ok ? '' : `\n⚠ QA: ${output.issues.join('; ')}`;
        await this.clipRepository.transition(clip.id, {
            from: [ClipStatusEnum.RENDERED],
            to: ClipStatusEnum.RENDERED,
            patch: { agentNotes: `${clip.agentNotes || ''}${qaNote}`.trim() || null },
        });
        await this.stage(clip.id, 'review');
        await this.clipModerationService.submitForReview(clip.id);
        return { ok: output.ok, issues: output.issues };
    }

    /** После ❌: та же сессия Claude (помнит окно, транскрипт и свои прошлые решения) + комментарий. */
    private async redo({ clipId, revision }: EditorJob, job: Job<EditorJob>) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip || clip.status !== ClipStatusEnum.REJECTED || clip.revision !== revision) return { skipped: true };

        const history: { revision: number; comment: string }[] = clip.meta?.reviewHistory || [];
        const earlier = history.slice(0, -1);
        const camSheet = await this.camSheet(clip);
        const feedback = [
            `TASK redo. The moderator REJECTED revision ${clip.revision} of clip #${clip.id} with this comment:`,
            `"${clip.reviewComment}"`,
            earlier.length
                ? `EARLIER requests for this clip — they ALL still apply unless the new comment cancels them; check each one is done:\n${earlier.map((h) => `- (rev ${h.revision}) "${h.comment}"`).join('\n')}`
                : '',
            `Your previous version: start ${clip.startSec}s, length ${clip.lengthSec}s, hooks "${clip.hook1}" / "${clip.hook2}", game pill "${clip.game}", killTimes ${JSON.stringify(clip.killTimes)}.`,
            'Make a new version that addresses EVERY request (same source window). The game-mode pill is the `game` field (e.g. MULTIPLAYER instead of DMZ) — set it when asked.',
            'Your startSec/lengthSec go to the render as you return them (only clamped to the window). If the moderator says the first frames are empty (no webcam / no video) — that is a gap in the downloaded stream; the render now skips it by itself, so KEEP the start (do not cut content for it) unless the footage itself is a loading/black screen.',
            camSheet
                ? `WEBCAM: the current webcam crop is ${clip.meta.layout.cam} (w:h:x:y, red box). Full source frame with a 100 px grid (yellow numbers = px): ${this.renderService.abs(camSheet)}. If any request is about the webcam (crop, zoom, too tight/wide, cut off, overlay junk, position) — open it and return a new \`cam\` that frames the streamer's face cam cleanly (whole face + shoulders, no stream overlay/decorations, aspect ≈ 2.1:1). Otherwise omit \`cam\`.`
                : '',
            'In `reason` (IN RUSSIAN) list each moderator request and what you did for it. Use decision "discard" only if the comment says to drop it.',
        ]
            .filter(Boolean)
            .join('\n');

        let output: EditorDecision;
        let sessionId: string = clip.meta?.editorSessionId;
        try {
            if (!clip.meta?.editorSessionId) throw new Error('no session to resume');
            ({ output } = await this.agentRunnerService.run<EditorDecision>({
                agent: AgentNameEnum.EDITOR,
                jobId: String(job.id),
                resumeSessionId: clip.meta.editorSessionId,
                prompt: feedback,
                tools: ['Read'],
                allowedTools: ['Read'],
                jsonSchema: DECISION_SCHEMA,
                maxTurns: 10,
                entityType: 'clip',
                entityId: clip.id,
            }));
        } catch (error) {
            // Сессия потерялась/сломалась — собираем контекст заново
            this.logger.warn(`clip #${clip.id}: resume failed (${error.message}), fresh run`);
            const run = await this.agentRunnerService.run<EditorDecision>({
                agent: AgentNameEnum.EDITOR,
                jobId: String(job.id),
                prompt: `${await this.decidePrompt(clip)}\n\n${feedback}`,
                tools: ['Read'],
                allowedTools: ['Read'],
                jsonSchema: DECISION_SCHEMA,
                maxTurns: 12,
                entityType: 'clip',
                entityId: clip.id,
            });
            output = run.output;
            sessionId = run.sessionId;
        }
        return await this.applyDecision(clip, output, ClipStatusEnum.REJECTED, sessionId);
    }

    // ---------------------------------------------------------------- применение решений

    /**
     * sessionId пишем здесь, в том же UPDATE, что и параметры: отдельный patchMeta перед этим
     * затирался устаревшей копией clip.meta — и переделка теряла сессию (баг 11.11).
     */
    private async applyDecision(clip: Clip, decision: EditorDecision, from: ClipStatusEnum, sessionId?: string) {
        const meta = { ...clip.meta, ...(sessionId ? { editorSessionId: sessionId } : {}) };
        if (decision.decision === 'discard') {
            await this.clipRepository.transition(clip.id, {
                from: [from],
                to: ClipStatusEnum.DISCARDED,
                patch: { agentNotes: `🗑 ${decision.reason}`, meta: { ...meta, editorStage: 'discarded' } },
            });
            await this.telegramService.notify(`🗑 Editor отбраковал кандидата #${clip.id}: ${escapeHtml(decision.reason)}`, { silent: true });
            return { discarded: decision.reason };
        }

        const params = this.clampToWindow(clip, decision);
        const revision = from === ClipStatusEnum.FOUND ? clip.revision : clip.revision + 1;
        const moved = await this.clipRepository.transition(clip.id, {
            from: [from],
            to: ClipStatusEnum.FOUND,
            patch: {
                ...params,
                ...(decision.game?.trim() ? { game: decision.game.trim().toUpperCase().slice(0, 16) } : {}),
                caption: decision.caption,
                youtubeTitle: decision.youtubeTitle,
                agentNotes: decision.reason,
                revision,
                filePath: null,
                meta: { ...meta, ...this.camPatch(meta, decision.cam), editorStage: 'rendering', skipCheck: false, autoFixes: from === ClipStatusEnum.FOUND ? clip.meta?.autoFixes || 0 : 0 },
            },
        });
        if (!moved) return { skipped: true };
        await this.clipRenderService.enqueue({ id: clip.id, revision });
        return { revision, ...params };
    }

    /** Кроп вебки от Editor — только валидный прямоугольник внутри кадра 1920x1080. */
    private camPatch(meta: Record<string, any>, cam?: string) {
        const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(cam?.trim() || '');
        if (!m || !meta?.layout?.cam) return {};
        const [w, h, x, y] = m.slice(1).map(Number);
        if (w < 120 || h < 60 || x + w > 1920 || y + h > 1080) return {};
        return { layout: { ...meta.layout, cam: `${w}:${h}:${x}:${y}` } };
    }

    /** Лист для правки вебки: кадр из середины текущего клипа. Без вебки в раскладке — не нужен. */
    private async camSheet(clip: Clip): Promise<string | null> {
        if (!clip.meta?.layout?.cam) return null;
        const sourcePath = (await clip.$get('source'))?.localPath;
        if (!sourcePath) return null;
        try {
            return await this.renderService.camSheet(sourcePath, clip.startSec + clip.lengthSec / 2, clip.meta.layout.cam, join(this.workDir(clip.id), `cam_r${clip.revision}.jpg`));
        } catch (error) {
            this.logger.warn(`clip #${clip.id}: cam sheet failed (${error.message})`);
            return null;
        }
    }

    private async applyFix(clip: Clip, fix: EditorParamsFix, issues: string[], autoFixes: number) {
        const params = this.clampToWindow(clip, { ...this.currentParams(clip), ...fix });
        const revision = clip.revision + 1;
        const moved = await this.clipRepository.transition(clip.id, {
            from: [ClipStatusEnum.RENDERED],
            to: ClipStatusEnum.FOUND,
            patch: {
                ...params,
                revision,
                filePath: null,
                agentNotes: `${clip.agentNotes || ''}\n🔧 автоправка: ${issues.join('; ')}`.trim(),
                meta: { ...clip.meta, editorStage: 'rendering', autoFixes },
            },
        });
        if (moved) await this.clipRenderService.enqueue({ id: clip.id, revision });
        return moved;
    }

    private clampToWindow(clip: Clip, p: Pick<EditorDecision, 'startSec' | 'lengthSec' | 'hook1' | 'hook2' | 'killTimes'>) {
        const { windowStart = 0, windowLength = 600 } = clip.meta?.candidate || {};
        return clampToWindow({ windowStart, windowLength, isCampaign: Boolean(clip.campaignKey) }, p);
    }

    private currentParams(clip: Clip) {
        return { startSec: clip.startSec, lengthSec: clip.lengthSec, hook1: clip.hook1, hook2: clip.hook2, killTimes: clip.killTimes };
    }

    private async decidePrompt(clip: Clip) {
        const { windowStart, windowLength, idea, vodOffsetSec, momentAtSec } = clip.meta.candidate;
        const hms = (sec: number) => [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), Math.floor(sec % 60)].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':');
        const analysis: EditorAnalysis = JSON.parse(await readFile(this.renderService.abs(clip.meta.analysisPath), 'utf8'));
        const at = (t: number) => (windowStart + t).toFixed(1);
        const transcript = this.phrases(analysis).map((s) => `[${at(s.start)}–${at(s.end)}] ${s.text}`).join('\n') || '(no speech detected)';
        const peaks = analysis.peaks.map((t) => `${Math.round(windowStart + t)}s`).join(', ');

        return [
            'TASK decide.',
            `Candidate clip #${clip.id}. Streamer: ${clip.streamer || '—'} (${clip.meta.streamerUrl || ''}). Game mode: ${clip.game}${/^(WARZONE|DMZ)$/.test(clip.game || '') ? '' : ' (not Call of Duty — adapt hook/kills to this game)'}.`,
            clip.campaignKey ? `CAMPAIGN clip: ${clip.campaignKey} — follow its rules from CLAUDE.md.` : 'Streamer clip (not a campaign).',
            `Source window: ${windowStart}s – ${windowStart + windowLength}s of the source file (all times below are SOURCE seconds).`,
            vodOffsetSec != null
                ? `This source file is a cut of the stream starting at stream time ${hms(vodOffsetSec)}. Timestamps in the hint like "3:18" or "3:18:05" are STREAM times (hours:minutes), not file seconds — they map into this file.${momentAtSec != null ? ` The flagged moment is at about SOURCE ${Math.round(momentAtSec)}s.` : ''}`
                : '',
            idea ? `Hint from the human: ${idea}` : '',
            '',
            'TRANSCRIPT:',
            transcript,
            '',
            `LOUDEST SECONDS (shouts/reactions/gunfire): ${peaks || '—'}`,
            '',
            'CONTACT SHEETS (open each with Read; centre crop, 1 frame/s, label = source second):',
            ...clip.meta.sheets.map((s: string) => this.renderService.abs(s)),
            '',
            `Approved hook style examples: ${HOOK_EXAMPLES.join(' | ')}`,
            await this.playbookService.rulesFor('editor'),
            'Pick the single best moment and answer with the schema (startSec in SOURCE seconds, killTimes relative to the clip).',
        ]
            .filter((l) => l !== '')
            .join('\n');
    }

    /** Реплики, попадающие в окно клипа, во времени клипа. */
    private async clipTranscript(clip: Clip) {
        if (!clip.meta?.analysisPath) return '(no transcript)';
        const analysis: EditorAnalysis = JSON.parse(await readFile(this.renderService.abs(clip.meta.analysisPath), 'utf8'));
        const offset = clip.startSec - (clip.meta.candidate?.windowStart || 0);
        const lines = this.phrases(analysis)
            .filter((s) => s.end > offset && s.start < offset + clip.lengthSec)
            .map((s) => `[${Math.max(0, s.start - offset).toFixed(1)}–${(s.end - offset).toFixed(1)}] ${s.text}`);
        return lines.join('\n') || '(no speech)';
    }

    /**
     * Фразы по словам: whisper склеивает речь в сегменты по 15 с (видели 48–62.7 с), и агент
     * не может точно отрезать по реплике. Режем по паузам > 0.6 с или каждые ~4 с.
     */
    private phrases(analysis: EditorAnalysis) {
        if (!analysis.words?.length) return analysis.segments;
        const out: { start: number; end: number; text: string }[] = [];
        let cur: { start: number; end: number; text: string } | null = null;
        for (const w of analysis.words) {
            if (cur && (w.start - cur.end > 0.6 || w.end - cur.start > 4)) {
                out.push(cur);
                cur = null;
            }
            cur = cur ? { ...cur, end: w.end, text: `${cur.text} ${w.word}` } : { start: w.start, end: w.end, text: w.word };
        }
        if (cur) out.push(cur);
        return out;
    }

    private workDir(clipId: number) {
        return join(EDITOR_DIR, `clip_${clipId}`);
    }

    private async stage(clipId: number, editorStage: string) {
        await this.clipRepository.patchMeta(clipId, { editorStage });
    }
}
