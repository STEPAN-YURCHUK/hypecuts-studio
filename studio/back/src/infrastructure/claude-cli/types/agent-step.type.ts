/** Шаг агента из stream-json: вызов инструмента или реплика модели (коротко, без картинок). */
export type AgentStep = {
    /** Секунды от начала запуска. */
    t: number;
    kind: 'tool' | 'text';
    /** tool: имя инструмента (Read, mcp__…create_post). */
    tool?: string;
    /** tool: суть вызова (файл, запрос); text: начало реплики. */
    text: string;
};
