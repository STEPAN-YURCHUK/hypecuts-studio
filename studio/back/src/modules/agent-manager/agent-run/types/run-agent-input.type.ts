import { ClaudeRunOptions } from 'src/infrastructure/claude-cli/types/claude-run-options.type';
import { AgentNameEnum } from '../enums/agent-name.enum';

export type RunAgentInput = Omit<ClaudeRunOptions, 'agent'> & {
    agent: AgentNameEnum;
    /** false — запуск без .claude/agents/<agent>.md (тестовые пинги). */
    useAgentFile?: boolean;
    jobId?: string | null;
    entityType?: string | null;
    entityId?: number | null;
};
