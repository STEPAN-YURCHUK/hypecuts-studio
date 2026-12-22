import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';
import { IPlaybookEntryAttrs } from '../interfaces/playbook-entry.interface';
import { Proposal } from 'src/modules/analytics-manager/proposal/models/proposal.model';

/**
 * Одно правило playbook (`best_post_hours`, `hook_style`…). Таблица — источник правды,
 * playbook.json в корне HYPECUTS_HOME пересобирается из неё для агентов.
 */
@Table({ tableName: 'playbook' })
export class PlaybookEntry extends Model<PlaybookEntry, IPlaybookEntryAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false, unique: true })
    key: string;

    @Column({ type: DataType.JSONB, allowNull: false })
    value: any;

    @ForeignKey(() => Proposal)
    @Column({ type: DataType.INTEGER, allowNull: true })
    proposalId: number | null;

    @BelongsTo(() => Proposal, { onDelete: 'SET NULL' })
    proposal: Proposal;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 1 })
    version: number;
}
