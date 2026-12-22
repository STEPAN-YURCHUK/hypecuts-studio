/**
 * Модель на задачу (12.11). Решение владельца: Scout и Analyst — Fable, Editor — всегда Opus (качество важнее лимитов).
 * Sonnet — только Guardian, Haiku — механические вызовы Posty и служебное.
 * Frontmatter `model` в .claude/agents/*.md — значение по умолчанию; здесь — переопределения по задачам.
 */
export const AGENT_MODEL = {
    /** Publisher: строго копирует готовый JSON в вызовы Posty (используется в PostyMcpService). */
    PUBLISHER: 'haiku',
    /** QA готового клипа по листу кадров. */
    EDITOR_CHECK: 'opus',
    /** Ответы на вопросы модератора по клипу. */
    EDITOR_QA: 'opus',
    /** Выбор момента, хук, монтаж кампаний, переделки — качество клипа. */
    EDITOR_DECIDE: 'opus',
    /** Fable — самая сильная модель (решение владельца 12.11). */
    SCOUT: 'fable',
    /** Оценка и настройка найденных кампаний — правила брифа, деньги: Opus. */
    CAMPAIGN_SCOUT: 'fable',
    /** Fable — решение владельца 12.11. */
    ANALYST: 'fable',
    GUARDIAN: 'sonnet',
    SYSTEM: 'haiku',
} as const;

/** Какая модель на какой задаче — для страницы «Агенты». */
export const AGENT_MODEL_TASKS: Record<string, { task: string; model: string }[]> = {
    SCOUT: [
        { task: 'выбор моментов для клипов', model: AGENT_MODEL.SCOUT },
        { task: 'поиск и настройка кампаний', model: AGENT_MODEL.CAMPAIGN_SCOUT },
    ],
    EDITOR: [
        { task: 'момент, хук, подпись, монтаж', model: AGENT_MODEL.EDITOR_DECIDE },
        { task: 'проверка готового клипа', model: AGENT_MODEL.EDITOR_CHECK },
        { task: 'ответы на вопросы, чат дизайнов', model: AGENT_MODEL.EDITOR_QA },
    ],
    PUBLISHER: [{ task: 'публикация в Posty', model: AGENT_MODEL.PUBLISHER }],
    ANALYST: [{ task: 'разбор статистики', model: AGENT_MODEL.ANALYST }],
    GUARDIAN: [{ task: 'разбор инцидентов', model: AGENT_MODEL.GUARDIAN }],
};
