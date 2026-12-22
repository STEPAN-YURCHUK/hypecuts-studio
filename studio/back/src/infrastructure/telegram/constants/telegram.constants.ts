/** События бота → доменные модули слушают их через @OnEvent, telegram не импортирует домен. */
export const TELEGRAM_EVENT = {
    CALLBACK: 'telegram.callback',
    REPLY: 'telegram.reply',
} as const;

export const TELEGRAM_POLL_TIMEOUT_SEC = 30;
/** Bot API принимает видео до 50 МБ; больше — шлём текст без файла. */
export const TELEGRAM_MAX_VIDEO_BYTES = 49 * 1024 * 1024;
