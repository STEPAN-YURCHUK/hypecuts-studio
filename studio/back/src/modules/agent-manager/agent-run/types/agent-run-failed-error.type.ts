import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';

/** Не HTTP-ошибка: летит только внутри процессора очереди, чтобы Bull повторил джобу. */
export class AgentRunFailedError extends Error {
    constructor(
        readonly agentRunId: number,
        readonly status: AgentRunStatusEnum,
        readonly details: string,
    ) {
        super(`agent run #${agentRunId} ${status}: ${details.slice(0, 300)}`);
    }
}
