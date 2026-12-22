import { AgentNameEnum } from '../enums/agent-name.enum';

export type CreateAgentRunData = {
    agent: AgentNameEnum;
    jobId: string | null;
    sessionId: string;
    resumedFrom: string | null;
    prompt: string;
    entityType: string | null;
    entityId: number | null;
    startedAt: Date;
    /** Запрошенная модель (до ответа claude) — уточнится в finish. */
    model?: string | null;
};
