import { HttpException, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { TELEGRAM_EVENT } from 'src/infrastructure/telegram/constants/telegram.constants';
import { TelegramCallbackEvent, TelegramReplyEvent } from 'src/infrastructure/telegram/types/telegram-events.type';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { CLIP_EVENT, ClipEventPayload } from 'src/shared/events/clip-events.constants';
import { ClipErrorService } from '../../clip-error/services/clip-error.service';
import { ClipRepository } from '../repositories/clip.repository';
import { Clip } from '../models/clip.model';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { CLIP_CALLBACK, CLIP_REJECT_PROMPT_RE } from '../constants/clip.constants';
import { RejectClipInput } from '../types/reject-clip-input.type';

/**
 * Модерация: дашборд и Telegram ведут к одним и тем же approve/reject.
 * Переходы условные (только из IN_REVIEW), поэтому повторное нажатие или повторно
 * доставленный Telegram-апдейт ничего не меняют.
 */
@Injectable()
export class ClipModerationService {
    private readonly logger = new Logger(ClipModerationService.name);

    constructor(
        private readonly clipRepository: ClipRepository,
        private readonly clipErrorService: ClipErrorService,
        private readonly renderService: RenderService,
        private readonly telegramService: TelegramService,
        private readonly eventEmitter: EventEmitter2,
    ) {}

    /** Ручные клипы и ручная правка хука — сразу на модерацию; клипы Editor'а сначала проходят его QA. */
    @OnEvent(CLIP_EVENT.RENDERED)
    async onRendered({ clipId }: ClipEventPayload) {
        const clip = await this.clipRepository.findOne(clipId);
        if (clip?.meta?.editor && !clip.meta.skipCheck) return;
        await this.submitForReview(clipId);
    }

    /** RENDERED → IN_REVIEW + видео в Telegram. Вызывает и EditorService после QA. */
    async submitForReview(clipId: number) {
        const moved = await this.clipRepository.transition(clipId, {
            from: [ClipStatusEnum.RENDERED],
            to: ClipStatusEnum.IN_REVIEW,
        });
        if (!moved) return;
        await this.sendReview(clipId);
    }

    /** Повторная отправка на модерацию в Telegram (например, бот был недоступен). */
    async resendReview(id: number) {
        await this.clipErrorService.checkStatus(id, [ClipStatusEnum.IN_REVIEW]);
        const messageId = await this.sendReview(id);
        return { sent: Boolean(messageId) };
    }

    private async sendReview(clipId: number) {
        const clip = await this.clipRepository.findOne(clipId);
        const messageId = await this.telegramService.notifyVideo(
            this.renderService.abs(clip.filePath),
            this.reviewCaption(clip),
            {
                buttons: [[
                    { text: '✅ Одобрить', data: `${CLIP_CALLBACK.APPROVE}:${clip.id}` },
                    { text: '❌ Переделать', data: `${CLIP_CALLBACK.REJECT}:${clip.id}` },
                ]],
            },
        );
        if (messageId) {
            await this.clipRepository.patchMeta(clip.id, { telegramReviewMessageId: messageId });
        }
        return messageId;
    }

    async approve(id: number) {
        await this.clipErrorService.checkStatus(id, [ClipStatusEnum.IN_REVIEW]);
        await this.clipRepository.transition(id, {
            from: [ClipStatusEnum.IN_REVIEW],
            to: ClipStatusEnum.APPROVED,
            patch: { reviewComment: null },
        });
        await this.afterDecision(id, '✅ одобрен');
        await this.eventEmitter.emitAsync(CLIP_EVENT.APPROVED, { clipId: id } satisfies ClipEventPayload);
        return await this.clipRepository.findOne(id);
    }

    async reject(id: number, input: RejectClipInput) {
        await this.clipErrorService.checkStatus(id, [ClipStatusEnum.IN_REVIEW]);
        const clip = await this.clipRepository.findOne(id);
        // Все комментарии по клипу — Editor видит всю историю просьб, а не только последнюю
        const reviewHistory = [...(clip?.meta?.reviewHistory || []), { revision: clip?.revision ?? 0, comment: input.comment, at: new Date().toISOString() }];
        await this.clipRepository.transition(id, {
            from: [ClipStatusEnum.IN_REVIEW],
            to: ClipStatusEnum.REJECTED,
            patch: { reviewComment: input.comment, meta: { ...(clip?.meta || {}), reviewHistory } },
        });
        await this.afterDecision(id, `❌ на переделку: ${escapeHtml(input.comment)}`);
        await this.eventEmitter.emitAsync(CLIP_EVENT.REJECTED, { clipId: id } satisfies ClipEventPayload);
        return await this.clipRepository.findOne(id);
    }

    @OnEvent(TELEGRAM_EVENT.CALLBACK)
    async onTelegramCallback(event: TelegramCallbackEvent) {
        const match = /^clip:(approve|reject):(\d+)$/.exec(event.data || '');
        if (!match) return;
        const [, action, rawId] = match;
        const id = Number(rawId);

        if (action === 'approve') {
            try {
                await this.approve(id);
                await this.telegramService.answerCallback(event.callbackId, `Клип #${id} одобрен`);
            } catch (error) {
                await this.telegramService.answerCallback(event.callbackId, this.explain(error));
            }
            return;
        }

        // Отказ без комментария бесполезен Editor'у — просим ответить текстом
        await this.telegramService.answerCallback(event.callbackId);
        await this.telegramService.notify(`✏️ Клип #${id}: что исправить? Ответь на это сообщение.`, {
            forceReply: true,
            replyToMessageId: event.messageId,
        });
    }

    @OnEvent(TELEGRAM_EVENT.REPLY)
    async onTelegramReply(event: TelegramReplyEvent) {
        const match = CLIP_REJECT_PROMPT_RE.exec(event.replyToText);
        if (!match) return;
        const id = Number(match[1]);
        try {
            await this.reject(id, { comment: event.text.trim() });
        } catch (error) {
            await this.telegramService.notify(`Клип #${id}: ${escapeHtml(this.explain(error))}`);
        }
    }

    private async afterDecision(id: number, verdictHtml: string) {
        const clip = await this.clipRepository.findOne(id);
        const messageId = clip.meta?.telegramReviewMessageId;
        if (messageId) {
            await this.telegramService.clearButtons(messageId);
            await this.telegramService.notify(`Клип #${id} ${verdictHtml}`, { replyToMessageId: messageId, silent: true });
        }
    }

    private reviewCaption(clip: Clip) {
        const duration = clip.meta?.render?.durationSec ? `${Math.round(clip.meta.render.durationSec)} с` : '';
        return [
            `🎬 <b>Клип #${clip.id}</b> · ${escapeHtml(clip.streamer || clip.campaignKey || '')} · ${escapeHtml(clip.game || '')}`,
            `<b>${escapeHtml(clip.hook1 || '')}</b> / ${escapeHtml(clip.hook2 || '')}`,
            [duration, clip.revision ? `ревизия ${clip.revision}` : ''].filter(Boolean).join(' · '),
            clip.caption ? `\n📝 ${escapeHtml(clip.caption).slice(0, 300)}` : '',
            clip.agentNotes ? `\n🤖 <i>${escapeHtml(clip.agentNotes).slice(0, 400)}</i>` : '',
        ]
            .filter(Boolean)
            .join('\n');
    }

    private explain(error: any) {
        if (error instanceof HttpException) {
            const message = String(error.getResponse?.() ?? error.message);
            if (message.startsWith('clip_wrong_status')) return `Уже обработан (${message.split(':')[1]})`;
            if (message === 'clip_not_found') return 'Клип не найден';
            return message;
        }
        this.logger.error(error?.stack || error);
        return 'Ошибка, см. логи бэка';
    }
}
