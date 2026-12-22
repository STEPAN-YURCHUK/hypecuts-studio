import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { IIncidentAttrs } from '../interfaces/incident.interface';
import { IncidentKindEnum } from '../enums/incident-kind.enum';
import { IncidentStatusEnum } from '../enums/incident-status.enum';

/** Проблема, найденная Guardian: что, почему (диагноз), что сделано. dedupe_key — одна проблема = одна строка. */
@Table({ tableName: 'incidents' })
export class Incident extends Model<Incident, IIncidentAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    kind: IncidentKindEnum;

    @Column({ type: DataType.STRING, allowNull: false, unique: true })
    dedupeKey: string;

    @Column({ type: DataType.STRING, allowNull: true })
    entityType: string | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    entityId: number | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: IncidentStatusEnum.OPEN })
    status: IncidentStatusEnum;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: 'warning' })
    severity: 'info' | 'warning' | 'critical';

    @Column({ type: DataType.TEXT, allowNull: false })
    summary: string;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    details: Record<string, any>;

    @Column({ type: DataType.TEXT, allowNull: true })
    diagnosis: string | null;

    @Column({ type: DataType.FLOAT, allowNull: true })
    confidence: number | null;

    @Column({ type: DataType.STRING, allowNull: true })
    action: string | null;

    @Column({ type: DataType.JSONB, allowNull: true })
    actionResult: Record<string, any> | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    agentRunId: number | null;

    @Column({ type: DataType.DATE, allowNull: true })
    resolvedAt: Date | null;
}
