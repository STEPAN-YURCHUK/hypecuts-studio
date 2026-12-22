import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ClaudeCliService } from 'src/infrastructure/claude-cli/services/claude-cli.service';
import { AgentRunRepository } from '../repositories/agent-run.repository';
import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';
import { RunAgentInput } from '../types/run-agent-input.type';
import { RunAgentOutput } from '../types/run-agent-output.type';
import { AgentRunFailedError } from '../types/agent-run-failed-error.type';
import { AgentStep } from 'src/infrastructure/claude-cli/types/agent-step.type';

/** Больше шагов не храним — хватает понять ход мысли. */
const AGENT_STEPS_MAX = 120;

/**
 * Единственная точка запуска агентов: каждый вызов `claude -p` оставляет строку в agent_runs
 * (RUNNING → SUCCEEDED/FAILED/TIMEOUT). Вызывается только из процессора очереди `agent`,
 * которая гарантирует один запуск за раз.
 */
@Injectable()
export class AgentRunnerService implements OnApplicationBootstrap {
    private readonly logger = new Logger(AgentRunnerService.name);
    private readonly bootedAt = new Date();

    constructor(
        private readonly claudeCliService: ClaudeCliService,
        private readonly agentRunRepository: AgentRunRepository,
    ) {}

    async onApplicationBootstrap() {
        const count = await this.agentRunRepository.failOrphaned(this.bootedAt);
        if (count) {
            this.logger.warn(`marked ${count} orphaned agent run(s) as FAILED`);
        }
    }

    async run<T = any>(input: RunAgentInput): Promise<RunAgentOutput<T>> {
        const { agent, useAgentFile = true, jobId = null, entityType = null, entityId = null, ...options } = input;
        const sessionId = options.resumeSessionId ? options.resumeSessionId : options.sessionId || randomUUID();

        const agentRun = await this.agentRunRepository.create({
            agent,
            jobId,
            sessionId,
            resumedFrom: options.resumeSessionId || null,
            prompt: options.prompt,
            entityType,
            entityId,
            startedAt: new Date(),
            model: options.model || null,
        });

        // Шаги копим и сбрасываем в базу не чаще раза в 2 с — дашборд показывает, что агент делает сейчас
        const steps: AgentStep[] = [];
        let flushTimer: NodeJS.Timeout | null = null;
        const flush = () => {
            flushTimer = null;
            this.agentRunRepository.update(agentRun.id, { steps: steps.slice(-AGENT_STEPS_MAX) }).catch(() => undefined);
        };
        const result = await this.claudeCliService.run({
            ...options,
            sessionId: options.resumeSessionId ? undefined : sessionId,
            agent: useAgentFile ? agent.toLowerCase() : undefined,
            onStep: (step) => {
                steps.push(step);
                if (!flushTimer) flushTimer = setTimeout(flush, 2000);
            },
        });
        if (flushTimer) clearTimeout(flushTimer);

        const output = options.jsonSchema ? result.structuredOutput : result.result;
        const missingOutput = options.jsonSchema && output == null;
        const status = result.timedOut
            ? AgentRunStatusEnum.TIMEOUT
            : result.isError || missingOutput
              ? AgentRunStatusEnum.FAILED
              : AgentRunStatusEnum.SUCCEEDED;

        const error =
            status === AgentRunStatusEnum.SUCCEEDED
                ? null
                : [
                      result.timedOut && 'timeout',
                      missingOutput && 'no structured_output',
                      result.permissionDenials.length && `denied: ${JSON.stringify(result.permissionDenials)}`,
                      result.stderr.trim().slice(-2000),
                      !options.jsonSchema && result.result,
                  ]
                      .filter(Boolean)
                      .join('\n') || 'unknown error';

        await this.agentRunRepository.finish(agentRun.id, {
            status,
            sessionId: result.sessionId,
            result: output ?? null,
            rawOutput: result.stdout.slice(-100_000),
            error,
            usage: result.usage,
            costUsd: result.costUsd,
            model: result.model || options.model || null,
            numTurns: result.numTurns,
            durationMs: result.durationMs,
            exitCode: result.exitCode,
            rateLimit: result.rateLimit,
            steps: steps.slice(-AGENT_STEPS_MAX),
            finishedAt: new Date(),
        });

        if (status !== AgentRunStatusEnum.SUCCEEDED) {
            // Бросаем — Bull повторит джобу по attempts/backoff
            throw new AgentRunFailedError(agentRun.id, status, error);
        }

        return { agentRunId: agentRun.id, sessionId: result.sessionId, output };
    }
}
