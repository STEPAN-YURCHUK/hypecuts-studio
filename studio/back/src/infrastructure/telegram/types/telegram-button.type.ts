/** callback_data у Telegram — максимум 64 байта: `clip:approve:123`. */
export type TelegramButton = { text: string; data: string } | { text: string; url: string };
