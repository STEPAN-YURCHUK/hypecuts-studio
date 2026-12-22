export type TelegramCallbackEvent = {
    callbackId: string;
    data: string;
    messageId: number;
};

export type TelegramReplyEvent = {
    text: string;
    messageId: number;
    /** Текст сообщения, на которое ответили — из него достаём id клипа. */
    replyToText: string;
    replyToMessageId: number;
};
