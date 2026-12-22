import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { ISettingAttrs } from '../interfaces/setting.interface';

/** Системные переключатели (режим Guardian, пауза агентов) — key/value, переживают перезапуск. */
@Table({ tableName: 'settings', createdAt: false })
export class Setting extends Model<Setting, ISettingAttrs> {
    @Column({ type: DataType.STRING, primaryKey: true })
    key: string;

    @Column({ type: DataType.JSONB, allowNull: false })
    value: any;
}
