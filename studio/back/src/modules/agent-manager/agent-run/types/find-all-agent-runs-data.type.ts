import { AgentNameEnum } from '../enums/agent-name.enum';

export type FindAllAgentRunsData = {
    agent?: AgentNameEnum;
    status?: 'ok' | 'failed' | 'running';
    model?: 'fable' | 'opus' | 'sonnet' | 'haiku';
    limit: number;
    offset: number;
};
