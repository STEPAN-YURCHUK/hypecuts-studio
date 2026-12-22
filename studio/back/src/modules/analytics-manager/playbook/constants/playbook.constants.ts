/**
 * Ключи playbook, которые читает код. Analyst может предлагать только их:
 * - editor_rules / scout_rules — строки-правила в промпты Editor и Scout;
 * - publish_slots — слоты планировщика ["10:05", ...] по Киеву;
 * - platform_rules — лимиты по площадкам (максимум в день, слоты, без стримеров, без кампаний) — исполняет планировщик;
 * - notes — наблюдения без действия (код их не читает).
 */
export const PLAYBOOK_KEYS = ['editor_rules', 'scout_rules', 'publish_slots', 'platform_rules', 'notes'] as const;

export const PLAYBOOK_PLATFORMS = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'] as const;
export type PlaybookKey = (typeof PLAYBOOK_KEYS)[number];

/** Файл для людей и агентов (Read) — пересобирается из таблицы при каждом изменении. */
export const PLAYBOOK_FILE = 'playbook.json';
