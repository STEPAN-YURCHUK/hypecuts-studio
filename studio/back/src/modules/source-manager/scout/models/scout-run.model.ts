import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { IScoutRunAttrs } from '../interfaces/scout-run.interface';
import { ScoutRunStatusEnum } from '../enums/scout-run-status.enum';
import { ScoutMoment, ScoutPick } from '../types/scout-moment.type';
import { ScoutRunParams } from '../types/scout-run-params.type';

@Table({ tableName: 'scout_runs' })
export class ScoutRun extends Model<ScoutRun, IScoutRunAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    trigger: 'cron' | 'manual';

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: ScoutRunStatusEnum.SCANNING })
    status: ScoutRunStatusEnum;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    params: ScoutRunParams;

    /** Сколько кандидатов нужно было сделать. */
    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    needed: number;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
    moments: ScoutMoment[];

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
    picks: ScoutPick[];

    @Column({ type: DataType.INTEGER, allowNull: true })
    agentRunId: number | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    error: string | null;

    @Column({ type: DataType.DATE, allowNull: true })
    finishedAt: Date | null;
}
