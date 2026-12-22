import { AgentNameEnum } from '../enums/agent-name.enum';
import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';

export interface IAgentRunAttrs {
    agent: AgentNameEnum;
    jobId?: string | null;
    sessionId: string;
    resumedFrom?: string | null;
    status?: AgentRunStatusEnum;
    prompt: string;
    result?: any;
    rawOutput?: string | null;
    error?: string | null;
    usage?: Record<string, any> | null;
    costUsd?: number | null;
    model?: string | null;
    numTurns?: number | null;
    durationMs?: number | null;
    exitCode?: number | null;
    entityType?: string | null;
    entityId?: number | null;
    rateLimit?: Record<string, any> | null;
    startedAt: Date;
    finishedAt?: Date | null;
}
