export type ClaudeRateLimit = {
    status: string;
    fiveHour: { utilization: number; resetsAt: string | null } | null;
    sevenDay: { utilization: number; resetsAt: string | null } | null;
    capturedAt: string;
};

export type ClaudeRunResult = {
    sessionId: string;
    isError: boolean;
    /** Текст последнего ответа. */
    result: string | null;
    /** Ответ по --json-schema; null, если схемы не было или модель не дошла до ответа. */
    structuredOutput: any;
    usage: Record<string, any> | null;
    costUsd: number | null;
    numTurns: number | null;
    durationMs: number;
    permissionDenials: any[];
    /** Лимиты подписки из rate_limit_event (загрузка окон 5 ч / 7 дней). */
    rateLimit: ClaudeRateLimit | null;
    /** Модель, которой реально шёл запуск (system/init в stream-json). */
    model: string | null;
    exitCode: number | null;
    timedOut: boolean;
    stdout: string;
    stderr: string;
};
