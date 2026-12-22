export type RunAgentOutput<T = any> = {
    agentRunId: number;
    sessionId: string;
    /** structured_output, а без схемы — текст ответа. */
    output: T;
};
