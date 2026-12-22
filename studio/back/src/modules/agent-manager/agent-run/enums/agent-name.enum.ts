/** Совпадает с именем файла .claude/agents/<name>.md (в нижнем регистре). */
export enum AgentNameEnum {
    SCOUT = 'SCOUT',
    EDITOR = 'EDITOR',
    PUBLISHER = 'PUBLISHER',
    ANALYST = 'ANALYST',
    GUARDIAN = 'GUARDIAN',
    /** Служебные запуски (замер лимитов подписки) — без файла агента. */
    SYSTEM = 'SYSTEM',
}
