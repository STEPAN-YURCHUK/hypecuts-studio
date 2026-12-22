/** Публичный Client-ID веб-плеера Twitch (CLAUDE.md) — GQL без авторизации. */
export const TWITCH_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
export const TWITCH_GQL_URL = 'https://gql.twitch.tv/gql';

/** Пауза между запросами GQL — вежливость, чтобы не словить rate limit. */
export const TWITCH_GQL_DELAY_MS = 120;

/** Предел запросов на чат одного VOD (8 ч чата JoeWo ≈ 150 страниц). Дальше — выборка через шаг. */
export const TWITCH_CHAT_MAX_PAGES = 400;

/** Окно VOD меньше этого — пустое/битое (минута 1080p ≈ 50+ МБ). */
export const MIN_WINDOW_BYTES = 512 * 1024;

/** Паузы между повторами GQL при временном сбое Twitch («service error», 5xx). */
export const TWITCH_GQL_RETRY_DELAYS_MS = [2_000, 6_000, 15_000];
