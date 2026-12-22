import { Column, DataType, Model, Table } from 'sequelize-typescript';

export type DesignChatMessage = { role: 'user' | 'assistant'; text: string; at: string };

export interface IDesignAttrs {
    name: string;
    description: string | null;
    renderer: 'classic' | 'design';
    spec: Record<string, any>;
    builtin: boolean;
    defaultFor: 'webcam' | 'no_webcam' | null;
    chat: DesignChatMessage[];
}

/**
 * Дизайн оболочки клипа: фон, раскладка, вебка, пилюли, субтитры (JSON для _work/design_clip.py).
 * renderer 'classic' — утверждённый шаблон clip_v3.py, не редактируется.
 */
@Table({ tableName: 'designs' })
export class Design extends Model<Design, IDesignAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    name: string;

    @Column({ type: DataType.TEXT, allowNull: true })
    description: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: 'design' })
    renderer: 'classic' | 'design';

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    spec: Record<string, any>;

    @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
    builtin: boolean;

    /** 'webcam' / 'no_webcam' — дизайн по умолчанию для клипов с вебкой / без. */
    @Column({ type: DataType.STRING, allowNull: true })
    defaultFor: 'webcam' | 'no_webcam' | null;

    /** Переписка «настрой через чат» — чтобы агент помнил прошлые просьбы. */
    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
    chat: DesignChatMessage[];
}
