import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';
import { IClipQuestionAttrs } from '../interfaces/clip-question.interface';
import { Clip } from '../../clip/models/clip.model';

/** Вопрос модератора к Editor по клипу и ответ. Только разговор — клип не меняется. */
@Table({ tableName: 'clip_questions' })
export class ClipQuestion extends Model<ClipQuestion, IClipQuestionAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @ForeignKey(() => Clip)
    @Column({ type: DataType.INTEGER, allowNull: false })
    clipId: number;

    @BelongsTo(() => Clip, { onDelete: 'CASCADE' })
    clip: Clip;

    @Column({ type: DataType.TEXT, allowNull: false })
    question: string;

    @Column({ type: DataType.TEXT, allowNull: true })
    answer: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: 'PENDING' })
    status: 'PENDING' | 'ANSWERED' | 'FAILED';

    /** Откуда спросили — туда же отвечаем. */
    @Column({ type: DataType.STRING, allowNull: false, defaultValue: 'dashboard' })
    channel: 'dashboard' | 'telegram';

    @Column({ type: DataType.INTEGER, allowNull: true })
    agentRunId: number | null;

    @Column({ type: DataType.DATE, allowNull: true })
    answeredAt: Date | null;
}
