/**
 * Имена кронов (@Cron({ name })) — по ним SchedulerRegistry отдаёт время следующего запуска,
 * поэтому страница «Задачи» не может разойтись с реальным расписанием.
 */
export const CRON_TASK = {
    SCOUT: 'scout',
    CAMPAIGN_STOCK: 'campaign-stock',
    CAMPAIGN_SCOUT: 'campaign-scout',
    PLANNER: 'publish-planner',
    POSTY_SAFETY: 'posty-safety-net',
    CR_CATCH_UP: 'cr-catch-up',
    STATS: 'stats-collect',
    ANALYST: 'analyst',
    GUARDIAN: 'guardian-scan',
    GUARDIAN_SESSIONS: 'guardian-sessions',
    DIGEST: 'morning-digest',
    BACKUP: 'db-backup',
    CLEANUP: 'sources-cleanup',
} as const;

/** Человеческие подписи кронов: что делает и кто. */
export const CRON_TASK_LABEL: Record<string, { title: string; who: string; detail: string }> = {
    [CRON_TASK.SCOUT]: { title: 'Поиск свежих стримов', who: 'Scout', detail: 'Twitch: новые клипы и VOD, пики чата → кандидаты для Editor' },
    [CRON_TASK.CAMPAIGN_SCOUT]: { title: 'Поиск кампаний', who: 'Scout', detail: 'Новые кампании Content Rewards: оценка, настройка, подключение' },
    [CRON_TASK.CAMPAIGN_STOCK]: { title: 'Запас клипов кампаний', who: 'Editor', detail: 'Добирает клипы по каждой активной кампании до «держать N»' },
    [CRON_TASK.PLANNER]: { title: 'Расстановка по слотам', who: 'Publisher', detail: 'Одобренные клипы → свободные слоты → Posty' },
    [CRON_TASK.POSTY_SAFETY]: { title: 'Проверка выхода постов', who: 'Publisher', detail: 'Вышел ли пост, ссылка на видео; ошибки Posty' },
    [CRON_TASK.CR_CATCH_UP]: { title: 'Сабмиты Content Rewards', who: 'Система', detail: 'Вышедшие посты кампаний → Submit clip (окно 30 мин)' },
    [CRON_TASK.STATS]: { title: 'Сбор статистики', who: 'Система', detail: 'Просмотры TikTok/Instagram/YouTube и заработок CR' },
    [CRON_TASK.ANALYST]: { title: 'Разбор результатов', who: 'Analyst', detail: 'Что заходит → playbook для Editor и Scout' },
    [CRON_TASK.GUARDIAN]: { title: 'Проверки Guardian', who: 'Guardian', detail: 'Нули просмотров, ошибки, зависшие клипы, запас, лимиты' },
    [CRON_TASK.GUARDIAN_SESSIONS]: { title: 'Проверка входов', who: 'Guardian', detail: 'Сессии Content Rewards и Instagram живы' },
    [CRON_TASK.DIGEST]: { title: 'Утренняя сводка', who: 'Система', detail: 'Итоги за сутки в Telegram' },
    [CRON_TASK.BACKUP]: { title: 'Бэкап базы', who: 'Система', detail: 'pg_dump → studio/.data/backups' },
    [CRON_TASK.CLEANUP]: { title: 'Чистка исходников', who: 'Система', detail: 'Старые скачанные окна стримов' },
};

/** Подписи джоб очередей. */
export const JOB_LABEL: Record<string, string> = {
    PING: 'Проверка связи',
    PUBLISH_CLIP: 'Публикация клипа в Posty',
    CHECK_PUBLISHED: 'Проверка выхода постов',
    EDITOR_DECIDE: 'Editor выбирает момент',
    EDITOR_CHECK: 'Editor проверяет рендер',
    EDITOR_REDO: 'Editor переделывает',
    SCOUT_DECIDE: 'Scout отбирает кандидатов',
    IMPORT_POSTY_HISTORY: 'Импорт из Posty',
    ANALYST_RUN: 'Analyst разбирает статистику',
    USAGE_PROBE: 'Замер лимита подписки',
    GUARDIAN_DECIDE: 'Guardian разбирает инцидент',
    CAMPAIGN_DECIDE: 'Editor собирает клип кампании',
    CAMPAIGN_REDO: 'Editor переделывает клип кампании',
    POSTY_SYNC: 'Сверка с Posty',
    CLIP_QUESTION: 'Ответ Editor на вопрос',
    POSTY_CANCEL: 'Снятие поста из Posty',
    RENDER_CLIP: 'Рендер клипа',
    CR_SUBMIT: 'Сабмит в Content Rewards',
    EDITOR_PREPARE: 'Подготовка окна для Editor',
    SCOUT_SCAN: 'Scout сканирует Twitch',
    SCOUT_FETCH: 'Скачивание окна стрима',
    STATS_COLLECT: 'Сбор статистики',
    GUARDIAN_SCAN: 'Проверки Guardian',
    CAMPAIGN_PREPARE: 'Подготовка футажа кампании',
    CAMPAIGN_SCOUT: 'Scout оценивает кампании',
    CAMPAIGN_DISCOVER: 'Поиск кампаний Content Rewards',
    CAMPAIGN_JOIN: 'Подключение кампании (вступить + футаж)',
};
