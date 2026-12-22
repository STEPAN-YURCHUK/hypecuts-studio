import { TelegramButton } from './telegram-button.type';

export type TelegramSendOptions = {
    /** Ряды кнопок. */
    buttons?: TelegramButton[][];
    replyToMessageId?: number;
    /** Открыть у пользователя «ответ» на это сообщение — так собираем комментарий к отказу. */
    forceReply?: boolean;
    silent?: boolean;
};
