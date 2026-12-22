/** Какие файлы .claude/agents можно читать и править с дашборда (только эти имена — защита от путей). */
export const AGENT_INSTRUCTION_NAMES = ['scout', 'editor', 'publisher', 'analyst', 'guardian'] as const;
export type AgentInstructionName = (typeof AGENT_INSTRUCTION_NAMES)[number];

/** Подписи для дашборда. */
export const AGENT_INSTRUCTION_LABEL: Record<AgentInstructionName, string> = {
    scout: 'Scout — выбирает моменты и кампании',
    editor: 'Editor — монтирует клип, хуки, подписи, проверка кадров',
    publisher: 'Publisher — публикует через Posty',
    analyst: 'Analyst — разбирает статистику и предлагает правила',
    guardian: 'Guardian — разбирается с проблемами постов',
};

/** Сколько прошлых версий хранить на агента. */
export const AGENT_INSTRUCTION_HISTORY_MAX = 50;

/** Минимум текста — пустой файл агента сломает его работу. */
export const AGENT_INSTRUCTION_MIN_BODY = 200;
