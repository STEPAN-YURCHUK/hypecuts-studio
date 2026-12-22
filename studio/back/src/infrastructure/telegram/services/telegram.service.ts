import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { openAsBlob, statSync } from 'fs';
import { basename } from 'path';
import { getTelegramConfig } from 'src/config/telegram.config';
import { TelegramConfig } from '../types/telegram-config.type';
import { TelegramSendOptions } from '../types/telegram-send-options.type';
import { TelegramCallbackEvent, TelegramReplyEvent } from '../types/telegram-events.type';
import { TELEGRAM_EVENT, TELEGRAM_MAX_VIDEO_BYTES, TELEGRAM_POLL_TIMEOUT_SEC } from '../constants/telegram.constants';

/**
 * Bot API напрямую через fetch, long polling. Без токена — молча выключен (бэк работает и так).
 * Уведомления никогда не бросают: упавший Telegram не должен ронять публикацию или рендер.
 *
 * Апдейт подтверждается следующим getUpdates (offset). Если бэк упал между обработкой и
 * подтверждением, Telegram пришлёт нажатие ещё раз — поэтому обработчики идемпотентны
 * (например, одобрение срабатывает только из статуса IN_REVIEW).
 */
@Injectable()
export class TelegramService implements OnApplicationBootstrap, OnApplicationShutdown {
    private readonly logger = new Logger(TelegramService.name);
    private readonly config: TelegramConfig;
    private polling = false;
    private abort: AbortController | null = null;

    constructor(
        private readonly configService: ConfigService,
        private readonly eventEmitter: EventEmitter2,
    ) {
        this.config = getTelegramConfig(configService);
    }

    get enabled() {
        return Boolean(this.config.token && this.config.chatId);
    }

    onApplicationBootstrap() {
        if (!this.enabled) {
            this.logger.warn('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set — bot disabled');
            return;
        }
        this.polling = true;
        void this.pollLoop();
        // Тихо: частые сообщения о старте = бэк падает и launchd его поднимает
        void this.notify('🟢 Studio запущен', { silent: true });
    }

    onApplicationShutdown() {
        this.polling = false;
        this.abort?.abort();
    }

    /** Уведомление: ошибки логируются, наружу не летят. Возвращает message_id или null. */
    async notify(html: string, options: TelegramSendOptions = {}): Promise<number | null> {
        try {
            return await this.sendMessage(html, options);
        } catch (error) {
            this.logger.error(`notify failed: ${error.message}`);
            return null;
        }
    }

    async sendMessage(html: string, options: TelegramSendOptions = {}): Promise<number | null> {
        if (!this.enabled) return null;
        const result = await this.call('sendMessage', {
            chat_id: this.config.chatId,
            text: html,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
            ...this.extras(options),
        });
        return result.message_id;
    }

    /** Видео с подписью и кнопками; слишком большой файл — текстом. Никогда не бросает. */
    async notifyVideo(absPath: string, captionHtml: string, options: TelegramSendOptions = {}): Promise<number | null> {
        if (!this.enabled) return null;
        try {
            if (statSync(absPath).size > TELEGRAM_MAX_VIDEO_BYTES) {
                return await this.sendMessage(`${captionHtml}\n\n<i>(файл больше 50 МБ — смотри в дашборде)</i>`, options);
            }
            const form = new FormData();
            form.append('chat_id', this.config.chatId);
            form.append('caption', captionHtml);
            form.append('parse_mode', 'HTML');
            form.append('supports_streaming', 'true');
            for (const [key, value] of Object.entries(this.extras(options))) {
                form.append(key, typeof value === 'string' ? value : JSON.stringify(value));
            }
            form.append('video', await openAsBlob(absPath, { type: 'video/mp4' }), basename(absPath));
            const result = await this.call('sendVideo', form);
            return result.message_id;
        } catch (error) {
            this.logger.error(`notifyVideo failed: ${error.message}`);
            return await this.notify(captionHtml, options);
        }
    }

    async answerCallback(callbackId: string, text?: string) {
        try {
            await this.call('answerCallbackQuery', { callback_query_id: callbackId, text });
        } catch (error) {
            this.logger.warn(`answerCallback failed: ${error.message}`);
        }
    }

    /** Убрать кнопки под сообщением после решения — чтобы не нажать дважды. */
    async clearButtons(messageId: number) {
        try {
            await this.call('editMessageReplyMarkup', {
                chat_id: this.config.chatId,
                message_id: messageId,
                reply_markup: { inline_keyboard: [] },
            });
        } catch (error) {
            this.logger.warn(`clearButtons failed: ${error.message}`);
        }
    }

    private extras(options: TelegramSendOptions) {
        const extras: Record<string, any> = {};
        if (options.silent) extras.disable_notification = true;
        if (options.replyToMessageId) extras.reply_parameters = { message_id: options.replyToMessageId };
        if (options.buttons?.length) {
            extras.reply_markup = {
                inline_keyboard: options.buttons.map((row) =>
                    row.map((b) => ('url' in b ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data })),
                ),
            };
        } else if (options.forceReply) {
            extras.reply_markup = { force_reply: true, input_field_placeholder: 'Что исправить?' };
        }
        return extras;
    }

    private async call(method: string, body: Record<string, any> | FormData, signal?: AbortSignal) {
        const isForm = body instanceof FormData;
        const response = await fetch(`https://api.telegram.org/bot${this.config.token}/${method}`, {
            method: 'POST',
            headers: isForm ? undefined : { 'Content-Type': 'application/json' },
            body: isForm ? body : JSON.stringify(body),
            signal,
        });
        const data = await response.json();
        if (!data.ok) {
            // В тексте ошибки нет токена — URL с ним не логируем
            throw new Error(`telegram ${method}: ${data.error_code} ${data.description}`);
        }
        return data.result;
    }

    private async pollLoop() {
        let offset = 0;
        while (this.polling) {
            this.abort = new AbortController();
            try {
                const updates = await this.call(
                    'getUpdates',
                    { offset, timeout: TELEGRAM_POLL_TIMEOUT_SEC, allowed_updates: ['message', 'callback_query'] },
                    this.abort.signal,
                );
                for (const update of updates) {
                    offset = update.update_id + 1;
                    await this.dispatch(update);
                }
            } catch (error) {
                if (!this.polling) return;
                this.logger.warn(`getUpdates failed: ${error.message}; retry in 5s`);
                await new Promise((r) => setTimeout(r, 5_000));
            }
        }
    }

    private async dispatch(update: any) {
        const callback = update.callback_query;
        const message = update.message;
        const chatId = String(callback?.message?.chat?.id ?? message?.chat?.id ?? '');
        // Чужие чаты игнорируем: бот публичный по username, нажать может кто угодно
        if (chatId !== String(this.config.chatId)) {
            this.logger.warn(`ignored update from foreign chat ${chatId}`);
            return;
        }

        try {
            if (callback) {
                await this.eventEmitter.emitAsync(TELEGRAM_EVENT.CALLBACK, {
                    callbackId: callback.id,
                    data: callback.data,
                    messageId: callback.message?.message_id,
                } satisfies TelegramCallbackEvent);
            } else if (message?.text && message.reply_to_message) {
                await this.eventEmitter.emitAsync(TELEGRAM_EVENT.REPLY, {
                    text: message.text,
                    messageId: message.message_id,
                    replyToText: message.reply_to_message.text || message.reply_to_message.caption || '',
                    replyToMessageId: message.reply_to_message.message_id,
                } satisfies TelegramReplyEvent);
            } else if (message?.text === '/start' || message?.text === '/ping') {
                await this.notify('🟢 HypeCuts Studio на связи.');
            }
        } catch (error) {
            this.logger.error(`telegram handler failed: ${error.message}`);
        }
    }
}
