import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';
import { IProposalAttrs } from '../interfaces/proposal.interface';
import { ProposalStatusEnum } from '../enums/proposal-status.enum';
import { AgentRun } from 'src/modules/agent-manager/agent-run/models/agent-run.model';

/** Идея Analyst. При одобрении playbook_patch применяется к playbook. */
@Table({ tableName: 'proposals' })
export class Proposal extends Model<Proposal, IProposalAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @ForeignKey(() => AgentRun)
    @Column({ type: DataType.INTEGER, allowNull: true })
    agentRunId: number | null;

    @BelongsTo(() => AgentRun, { onDelete: 'SET NULL' })
    agentRun: AgentRun;

    @Column({ type: DataType.TEXT, allowNull: false })
    title: string;

    @Column({ type: DataType.TEXT, allowNull: false })
    text: string;

    /** Цифры, на которых основана идея (посты, просмотры) — показываются в UI. */
    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    evidence: Record<string, any>;

    /** { key: value } — что поменяется в playbook при одобрении. */
    @Column({ type: DataType.JSONB, allowNull: true })
    playbookPatch: Record<string, any> | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: ProposalStatusEnum.PENDING })
    status: ProposalStatusEnum;

    @Column({ type: DataType.TEXT, allowNull: true })
    decisionComment: string | null;

    @Column({ type: DataType.DATE, allowNull: true })
    decidedAt: Date | null;
}
