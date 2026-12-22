import { AgentStep } from 'src/infrastructure/claude-cli/types/agent-step.type';
import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';

export type FinishAgentRunData = {
    status: AgentRunStatusEnum;
    sessionId: string;
    result: any;
    rawOutput: string | null;
    error: string | null;
    usage: Record<string, any> | null;
    costUsd: number | null;
    model: string | null;
    numTurns: number | null;
    durationMs: number;
    exitCode: number | null;
    rateLimit: Record<string, any> | null;
    steps: AgentStep[];
    finishedAt: Date;
};
