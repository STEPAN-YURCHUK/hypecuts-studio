import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Job } from 'bull';
import { existsSync } from 'fs';
import { join } from 'path';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { TELEGRAM_EVENT } from 'src/infrastructure/telegram/constants/telegram.constants';
import { TelegramReplyEvent } from 'src/infrastructure/telegram/types/telegram-events.type';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { ClipRepository } from '../../clip/repositories/clip.repository';
import { Clip } from '../../clip/models/clip.model';
import { ClipQuestionRepository } from '../repositories/clip-question.repository';

type QuestionJob = { questionId: number };

const RULES = [
    'You are the Editor answering the moderator\'s QUESTION about this clip. Answer in Russian, short and concrete (2–6 sentences).',
    'Do NOT change anything and do NOT return a new version — this is only a conversation.',
    'If the honest answer is "this should be changed", say what exactly, and remind the moderator to use ✏️ (edit hook/caption) or ❌ with a comment (re-cut) on the clip card.',
    'If you are not sure (e.g. you cannot see something on the sheets), say so instead of guessing.',
    'Plain text only: no markdown (no **, #, backticks); use simple "- " lines for lists.',
];

/**
 * Вопросы модератора к Editor по клипу (дашборд и Telegram). Если клип делал Editor — вопрос идёт
 * в ТУ ЖЕ сессию Claude (--resume): он помнит окно, транскрипт, кадры и почему так решил,
 * а разговор потом учтётся при переделке. Иначе — свежий запуск с контекстом клипа.
 */
@Injectable()
export class ClipQuestionService implements OnModuleInit {
    private readonly logger = new Logger(ClipQuestionService.name);

    constructor(
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly renderService: RenderService,
        private readonly telegramService: TelegramService,
        private readonly clipRepository: ClipRepository,
        private readonly clipQuestionRepository: ClipQuestionRepository,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.CLIP_QUESTION, (data: QuestionJob, job) => this.answer(data, job));
    }

    async list(clipId: number) {
        return await this.clipQuestionRepository.findByClip(clipId);
    }

    async ask(clipId: number, question: string, channel: 'dashboard' | 'telegram' = 'dashboard', telegramMessageId?: number) {
        const clip = await this.clipRepository.findOne(clipId);
        if (!clip) throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        const row = await this.clipQuestionRepository.create({ clipId, question: question.trim(), channel });
        // Человек ждёт ответа — вне очереди плановых агентов
        await this.agentQueueService.enqueue<QuestionJob>(AGENT_JOB.CLIP_QUESTION, { questionId: row.id }, { jobId: `clip-question-${row.id}`, attempts: 2, priority: 1 });
        if (telegramMessageId) await this.clipRepository.patchMeta(clipId, { [`tgQuestion_${row.id}`]: telegramMessageId });
        return row;
    }

    /** Ответ на видео модерации в Telegram с «?» — вопрос к Editor. */
    @OnEvent(TELEGRAM_EVENT.REPLY)
    async onTelegramReply(event: TelegramReplyEvent) {
        const text = event.text.trim();
        if (!text.endsWith('?') && !text.startsWith('?')) return;
        const clip = await this.clipRepository.findByTelegramReviewMessage(event.replyToMessageId);
        if (!clip) return;
        await this.ask(clip.id, text.replace(/^\?\s*/, ''), 'telegram', event.messageId);
        await this.telegramService.notify(`💬 Спросил Editor про клип #${clip.id} — ответ придёт сюда.`, { replyToMessageId: event.messageId, silent: true });
    }

    private async answer({ questionId }: QuestionJob, job: Job<QuestionJob>) {
        const question = await this.clipQuestionRepository.findOne(questionId);
        if (!question || question.status !== 'PENDING') return { skipped: true };
        const clip = await this.clipRepository.findOne(question.clipId);

        const prompt = [`TASK question. Moderator asks about clip #${clip.id}: "${question.question}"`, ...RULES].join('\n');
        let result: { output: string; agentRunId: number };
        try {
            if (!clip.meta?.editorSessionId) throw new Error('no session');
            result = await this.agentRunnerService.run<string>({
                agent: AgentNameEnum.EDITOR,
                jobId: String(job.id),
                resumeSessionId: clip.meta.editorSessionId,
                prompt,
                tools: ['Read'],
                allowedTools: ['Read'],
                model: AGENT_MODEL.EDITOR_QA,
                maxTurns: 6,
                entityType: 'clip',
                entityId: clip.id,
            });
        } catch {
            // Клип не от Editor (ручной/импорт) или сессия потерялась — собираем контекст заново
            result = await this.agentRunnerService.run<string>({
                agent: AgentNameEnum.EDITOR,
                jobId: String(job.id),
                prompt: `${await this.context(clip)}\n\n${prompt}`,
                tools: ['Read'],
                allowedTools: ['Read'],
                model: AGENT_MODEL.EDITOR_QA,
                maxTurns: 6,
                entityType: 'clip',
                entityId: clip.id,
            });
        }

        const answer = String(result.output || '').trim() || '(пустой ответ)';
        await this.clipQuestionRepository.update(question.id, { answer, status: 'ANSWERED', agentRunId: result.agentRunId, answeredAt: new Date() });
        if (question.channel === 'telegram') {
            await this.telegramService.notify(`💬 <b>Editor про клип #${clip.id}</b>\n${escapeHtml(answer)}`, { replyToMessageId: clip.meta?.[`tgQuestion_${question.id}`] });
        }
        return { answered: true };
    }

    /** Контекст клипа для свежего запуска (без сессии Editor). */
    private async context(clip: Clip) {
        const sheet = join('studio/.data/editor', `clip_${clip.id}`, `check_r${clip.revision}.jpg`);
        return [
            `CLIP #${clip.id} (${clip.template}${clip.campaignKey ? `, campaign ${clip.campaignKey}` : ''}${clip.streamer ? `, streamer ${clip.streamer}` : ''}), status ${clip.status}, revision ${clip.revision}.`,
            `Hooks: "${clip.hook1 || ''}" / "${clip.hook2 || ''}". Length: ${clip.lengthSec ?? '?'} s${clip.startSec != null ? `, source window ${clip.startSec}s+` : ''}.`,
            clip.caption ? `Post caption: ${clip.caption}` : '',
            clip.youtubeTitle ? `YouTube title: ${clip.youtubeTitle}` : '',
            clip.agentNotes ? `Editor notes: ${clip.agentNotes}` : '',
            clip.reviewComment ? `Last rejection comment: ${clip.reviewComment}` : '',
            clip.meta?.campaignSpec ? `Montage spec: ${JSON.stringify(clip.meta.campaignSpec.segments || clip.meta.campaignSpec.pairs)}` : '',
            existsSync(this.renderService.abs(sheet)) ? `Frames of the rendered clip (open with Read): ${this.renderService.abs(sheet)}` : '',
        ]
            .filter(Boolean)
            .join('\n');
    }
}
