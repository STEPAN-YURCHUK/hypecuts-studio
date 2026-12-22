/** Guardian выполняет действие сам только при уверенности агента не ниже этой. */
export const GUARDIAN_MIN_CONFIDENCE = 0.7;

/**
 * Где подать апелляцию — по площадкам. В вебе этого нет (Instagram — только приложение),
 * поэтому подаёт человек; Guardian готовит текст и шаги.
 */
export const APPEAL_STEPS: Record<string, string> = {
    // Проверено 12.11 на клипе #18: текст не нужен, апелляция уходит одной кнопкой
    TIKTOK: 'Открой видео в приложении TikTok → нажми плашку «Visibility restricted» → «Appeal» справа вверху. Всё — текст писать не нужно, придёт «Appeal received». Если плашки нет — ограничения нет.',
    INSTAGRAM: 'Instagram (шаги примерные, ещё не проверены): Профиль → ☰ → «Статус аккаунта» → раздел про рекомендации → этот Reels → оспорить. Если его там нет — ограничения нет.',
    YOUTUBE: 'YouTube Studio (шаги примерные, ещё не проверены) → Контент → колонка «Ограничения» у видео → апелляция. Если ограничений нет — подавать нечего.',
};

/** На этих площадках апелляция без текста (одна кнопка). */
export const APPEAL_WITHOUT_TEXT = ['TIKTOK'];

/**
 * TikTok: 0 просмотров дольше стольких часов = ограничение показа. На этом аккаунте так было каждый раз
 * (#7, #8, #16, #18 — подтверждено в приложении), ждать дальше бессмысленно.
 */
export const TIKTOK_RESTRICTED_AFTER_H = 6;

/** «Ноль» — до 2 просмотров (свой просмотр + бот; #7 с 1 просмотром за 2 дня был ограничен). */
export const ZERO_VIEWS_MAX = 2;

/** Пост с ~0 просмотров считаем проблемой, если ему от 3 до 72 часов. */
export const ZERO_VIEWS_MIN_AGE_H = 3;
export const ZERO_VIEWS_MAX_AGE_H = 72;
/** …и у соседей на той же площадке за неделю есть хотя бы столько просмотров. */
export const ZERO_VIEWS_PEER_MIN = 30;

/** Клип без движения дольше — завис. */
export const STUCK_AFTER_MIN = 90;

/** Ниже — внеочередной Scout (если Scout не запускался последние 2 ч). */
export const LOW_STOCK_THRESHOLD = 5;

/** Загрузка 5-часового окна подписки, при которой ставим паузу плановым агентам. */
export const RATE_LIMIT_PAUSE_AT = 0.85;

export const GUARDIAN_DECISION_SCHEMA = {
    type: 'object',
    properties: {
        diagnosis: { type: 'string' },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        action: { type: 'string', enum: ['reedit_clip', 'wait', 'notify_appeal', 'accept', 'ask_human'] },
        reeditInstructions: { type: ['string', 'null'] },
        appealText: { type: ['string', 'null'] },
        messageRu: { type: 'string' },
    },
    required: ['diagnosis', 'confidence', 'action', 'reeditInstructions', 'appealText', 'messageRu'],
};
