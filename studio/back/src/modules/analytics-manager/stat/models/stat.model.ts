import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';
import { IStatAttrs } from '../interfaces/stat.interface';
import { Post } from 'src/modules/publishing-manager/post/models/post.model';

/** Снимок метрик поста на момент captured_at. Строки только добавляются — кривая роста просмотров. */
@Table({ tableName: 'stats', updatedAt: false })
export class Stat extends Model<Stat, IStatAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @ForeignKey(() => Post)
    @Column({ type: DataType.INTEGER, allowNull: false })
    postId: number;

    @BelongsTo(() => Post, { onDelete: 'CASCADE' })
    post: Post;

    @Column({ type: DataType.DATE, allowNull: false })
    capturedAt: Date;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    views: number;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    likes: number;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    comments: number;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    shares: number;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    saves: number;

    /** Заработок Content Rewards по посту на момент снимка. */
    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    earningsCents: number;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    raw: Record<string, any>;
}
