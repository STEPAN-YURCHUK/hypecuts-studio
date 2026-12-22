export type TelegramConfig = {
    token: string | null;
    /** Единственный чат, которому бот пишет и чьи нажатия принимает. */
    chatId: string | null;
};
