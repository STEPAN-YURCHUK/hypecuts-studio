import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes, WhereOptions } from 'sequelize';
import { AgentTokenStats } from '../types/agent-stats.type';
import { AgentRun } from '../models/agent-run.model';
import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';
import { CreateAgentRunData } from '../types/create-agent-run-data.type';
import { FinishAgentRunData } from '../types/finish-agent-run-data.type';
import { FindAllAgentRunsData } from '../types/find-all-agent-runs-data.type';

@Injectable()
export class AgentRunRepository {
    constructor(@InjectModel(AgentRun) private readonly agentRunModel: typeof AgentRun) {}

    async create(data: CreateAgentRunData) {
        return await this.agentRunModel.create({ ...data, status: AgentRunStatusEnum.RUNNING });
    }

    /** Промежуточное сохранение (шаги по ходу запуска). */
    async update(id: number, data: Partial<FinishAgentRunData>) {
        await this.agentRunModel.update(data, { where: { id } });
    }

    /** Запуски агентов по сущности (клип, запуск Scout) — для ленты «что делал агент». */
    async findByEntity(entityType: string, entityIds: number[]) {
        if (!entityIds.length) return [];
        return await this.agentRunModel.findAll({
            where: { entityType, entityId: entityIds },
            attributes: ['id', 'agent', 'status', 'prompt', 'result', 'error', 'model', 'steps', 'entityType', 'entityId', 'startedAt', 'finishedAt', 'durationMs'],
            order: [['id', 'ASC']],
        });
    }

    async finish(id: number, data: FinishAgentRunData) {
        await this.agentRunModel.update(data, { where: { id } });
    }

    async findAll(data: FindAllAgentRunsData) {
        const STATUS = {
            ok: [AgentRunStatusEnum.SUCCEEDED],
            failed: [AgentRunStatusEnum.FAILED, AgentRunStatusEnum.TIMEOUT],
            running: [AgentRunStatusEnum.RUNNING],
        };
        const where: WhereOptions<AgentRun> = {
            ...(data.agent ? { agent: data.agent } : {}),
            ...(data.status ? { status: { [Op.in]: STATUS[data.status] } } : {}),
            ...(data.model ? { model: { [Op.iLike]: `%${data.model}%` } } : {}),
        };
        return await this.agentRunModel.findAndCountAll({
            where,
            // Сырой stdout тяжёлый — в списке не нужен
            attributes: { exclude: ['rawOutput'] },
            order: [['startedAt', 'DESC']],
            limit: data.limit,
            offset: data.offset,
        });
    }

    /** Сколько запусков по статусам — для фильтра журнала (с учётом выбранного агента). */
    async statusCounts(agent?: string) {
        const [row] = await this.agentRunModel.sequelize.query<any>(
            `SELECT count(*)::int AS all,
                    count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS ok,
                    count(*) FILTER (WHERE status IN ('FAILED','TIMEOUT'))::int AS failed,
                    count(*) FILTER (WHERE status = 'RUNNING')::int AS running
             FROM agent_runs ${agent ? 'WHERE agent = :agent' : ''}`,
            { replacements: { agent }, type: QueryTypes.SELECT },
        );
        return row;
    }

    async findOne(id: number) {
        return await this.agentRunModel.findByPk(id);
    }

    /** После краша бэка: процесс claude умер вместе с ним, строка навсегда осталась RUNNING. */
    async failOrphaned(startedBefore: Date) {
        const [count] = await this.agentRunModel.update(
            {
                status: AgentRunStatusEnum.FAILED,
                error: 'orphaned: backend restarted during run',
                finishedAt: new Date(),
            },
            { where: { status: AgentRunStatusEnum.RUNNING, startedAt: { [Op.lt]: startedBefore } } },
        );
        return count;
    }

    /** Токены и запуски по агентам с момента `since`. */
    async statsSince(since: Date): Promise<Record<string, AgentTokenStats>> {
        const rows = await this.agentRunModel.sequelize.query<any>(
            `SELECT agent,
                    count(*)::int AS runs,
                    count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
                    count(*) FILTER (WHERE status IN ('FAILED','TIMEOUT'))::int AS failed,
                    coalesce(sum((usage->>'input_tokens')::bigint + (usage->>'cache_creation_input_tokens')::bigint + (usage->>'cache_read_input_tokens')::bigint), 0)::bigint AS input_tokens,
                    coalesce(sum((usage->>'output_tokens')::bigint), 0)::bigint AS output_tokens,
                    coalesce(sum(cost_usd), 0)::float AS cost_usd,
                    avg(duration_ms)::int AS avg_duration_ms
             FROM agent_runs WHERE started_at >= :since GROUP BY agent`,
            { replacements: { since }, type: QueryTypes.SELECT },
        );
        return Object.fromEntries(
            rows.map((r) => [
                r.agent,
                {
                    runs: r.runs,
                    succeeded: r.succeeded,
                    failed: r.failed,
                    inputTokens: Number(r.input_tokens),
                    outputTokens: Number(r.output_tokens),
                    costUsd: Number(r.cost_usd),
                    avgDurationMs: r.avg_duration_ms,
                },
            ]),
        );
    }

    /** Что каждый агент делает прямо сейчас (RUNNING) и его последний запуск. */
    /** Какими моделями работал каждый агент за период. */
    async modelsSince(since: Date): Promise<{ agent: string; model: string; runs: number }[]> {
        return await this.agentRunModel.sequelize.query<any>(
            `SELECT agent, model, count(*)::int AS runs FROM agent_runs
             WHERE started_at >= :since AND model IS NOT NULL GROUP BY agent, model ORDER BY runs DESC`,
            { replacements: { since }, type: QueryTypes.SELECT },
        );
    }

    async runningAndLast() {
        const running = await this.agentRunModel.findAll({
            where: { status: AgentRunStatusEnum.RUNNING },
            attributes: ['id', 'agent', 'prompt', 'startedAt', 'entityType', 'entityId', 'jobId', 'model'],
        });
        const last = await this.agentRunModel.sequelize.query<any>(
            `SELECT DISTINCT ON (agent) id, agent, status, started_at AS "startedAt", finished_at AS "finishedAt", left(prompt, 120) AS prompt
             FROM agent_runs ORDER BY agent, started_at DESC`,
            { type: QueryTypes.SELECT },
        );
        return { running, last };
    }

    /** Последний снимок лимитов подписки. */
    async latestRateLimit() {
        return await this.agentRunModel.findOne({
            where: { rateLimit: { [Op.ne]: null } },
            attributes: ['rateLimit', 'finishedAt'],
            order: [['finishedAt', 'DESC']],
        });
    }

    /** Последние N запусков агента (для «падает подряд»). */
    async lastRuns(agent: string, limit: number) {
        return await this.agentRunModel.findAll({
            where: { agent, status: { [Op.ne]: AgentRunStatusEnum.RUNNING } } as any,
            attributes: ['id', 'status', 'error', 'startedAt', 'prompt'],
            order: [['startedAt', 'DESC']],
            limit,
        });
    }
}
