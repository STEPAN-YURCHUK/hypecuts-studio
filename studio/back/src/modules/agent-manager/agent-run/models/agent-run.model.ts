import { AgentStep } from 'src/infrastructure/claude-cli/types/agent-step.type';
import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { IAgentRunAttrs } from '../interfaces/agent-run.interface';
import { AgentNameEnum } from '../enums/agent-name.enum';
import { AgentRunStatusEnum } from '../enums/agent-run-status.enum';

/** Один запуск `claude -p`: промпт, ответ, расход. Лог агентов в UI читает эту таблицу. */
@Table({ tableName: 'agent_runs' })
export class AgentRun extends Model<AgentRun, IAgentRunAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    agent: AgentNameEnum;

    /** id джобы Bull, которая запустила агента. */
    @Column({ type: DataType.STRING, allowNull: true })
    jobId: string | null;

    /** --session-id запуска; по нему продолжаем диалог через --resume (переделка клипа). */
    @Column({ type: DataType.UUID, allowNull: false })
    sessionId: string;

    /** session_id, который продолжали (--resume), если запуск — продолжение. */
    @Column({ type: DataType.UUID, allowNull: true })
    resumedFrom: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: AgentRunStatusEnum.RUNNING })
    status: AgentRunStatusEnum;

    @Column({ type: DataType.TEXT, allowNull: false })
    prompt: string;

    /** structured_output (--json-schema) или текст ответа. */
    @Column({ type: DataType.JSONB, allowNull: true })
    result: any;

    @Column({ type: DataType.TEXT, allowNull: true })
    rawOutput: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    error: string | null;

    @Column({ type: DataType.JSONB, allowNull: true })
    usage: Record<string, any> | null;

    /** Условная стоимость из ответа CLI — по подписке не списывается, но показывает «вес» запуска. */
    @Column({ type: DataType.DECIMAL(10, 4), allowNull: true })
    costUsd: number | null;

    /** Модель Claude этого запуска (claude-opus-…, claude-sonnet-…). */
    @Column({ type: DataType.STRING, allowNull: true })
    model: string | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    numTurns: number | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    durationMs: number | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    exitCode: number | null;

    /** К чему относится запуск: `clip` / `source` / `post` + id. */
    @Column({ type: DataType.STRING, allowNull: true })
    entityType: string | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    entityId: number | null;

    /** Загрузка подписки после запуска: { fiveHour: { utilization, resetsAt }, sevenDay: … }. */
    @Column({ type: DataType.JSONB, allowNull: true })
    rateLimit: Record<string, any> | null;

    /** Шаги по ходу запуска: вызовы инструментов и реплики (см. AgentStep). */
    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
    steps: AgentStep[];

    @Column({ type: DataType.DATE, allowNull: false })
    startedAt: Date;

    @Column({ type: DataType.DATE, allowNull: true })
    finishedAt: Date | null;
}
