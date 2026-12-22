export type AgentTokenStats = {
    runs: number;
    succeeded: number;
    failed: number;
    /** input + cache_creation + cache_read: сколько контекста прочитано. */
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    avgDurationMs: number | null;
};
