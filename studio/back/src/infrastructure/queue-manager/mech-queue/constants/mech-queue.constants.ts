/**
 * Очередь `mech` — механика без Claude: рендер ffmpeg, загрузка файлов, Playwright, сбор статистики.
 * Два параллельных слота: рендер грузит CPU на минуту, сабмит в Content Rewards не должен его ждать.
 */
export const MECH_QUEUE = 'mech';
export const MECH_CONCURRENCY = 2;

export const MECH_JOB = {
    RENDER_CLIP: 'RENDER_CLIP',
    CR_SUBMIT: 'CR_SUBMIT',
    EDITOR_PREPARE: 'EDITOR_PREPARE',
    SCOUT_SCAN: 'SCOUT_SCAN',
    SCOUT_FETCH: 'SCOUT_FETCH',
    STATS_COLLECT: 'STATS_COLLECT',
    GUARDIAN_SCAN: 'GUARDIAN_SCAN',
    CAMPAIGN_PREPARE: 'CAMPAIGN_PREPARE',
    CAMPAIGN_DISCOVER: 'CAMPAIGN_DISCOVER',
    CAMPAIGN_JOIN: 'CAMPAIGN_JOIN',
} as const;

/**
 * Чья это фоновая работа (без Claude) и как её назвать на дашборде: карточка агента показывает
 * «работает в фоне», пока идёт скачивание/рендер его задачи — иначе она висела бы как «ждёт».
 */
export const MECH_JOB_OWNER: Record<string, { agent: string; label: string; entity: string }> = {
    SCOUT_SCAN: { agent: 'SCOUT', label: 'сканирует источники: эфиры, чат, клипы', entity: 'runId' },
    SCOUT_FETCH: { agent: 'SCOUT', label: 'скачивает выбранные моменты и ищет вебку', entity: 'runId' },
    CAMPAIGN_DISCOVER: { agent: 'SCOUT', label: 'просматривает кампании Content Rewards', entity: '' },
    CAMPAIGN_JOIN: { agent: 'SCOUT', label: 'подключает кампанию и качает футаж', entity: 'offerId' },
    EDITOR_PREPARE: { agent: 'EDITOR', label: 'готовит окно: транскрипт, громкость, кадры', entity: 'clipId' },
    CAMPAIGN_PREPARE: { agent: 'EDITOR', label: 'готовит футаж кампании', entity: 'clipId' },
    RENDER_CLIP: { agent: 'EDITOR', label: 'рендерит клип', entity: 'id' },
    CR_SUBMIT: { agent: 'PUBLISHER', label: 'сабмитит пост в Content Rewards', entity: 'postId' },
    STATS_COLLECT: { agent: 'ANALYST', label: 'собирает статистику постов', entity: '' },
    GUARDIAN_SCAN: { agent: 'GUARDIAN', label: 'проверяет посты и очереди', entity: '' },
};

export type MechJobName = (typeof MECH_JOB)[keyof typeof MECH_JOB] | string;
