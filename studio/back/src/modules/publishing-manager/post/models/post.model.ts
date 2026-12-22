import { BelongsTo, Column, DataType, ForeignKey, HasMany, Model, Table } from 'sequelize-typescript';
import { IPostAttrs } from '../interfaces/post.interface';
import { CrSubmitStatusEnum } from '../enums/cr-submit-status.enum';
import { PostPlatformEnum } from '../enums/post-platform.enum';
import { PostStatusEnum } from '../enums/post-status.enum';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { Stat } from 'src/modules/analytics-manager/stat/models/stat.model';

/**
 * Пост клипа на одной площадке. (clip_id, platform) UNIQUE — клип не уйдёт на площадку дважды;
 * idempotency_key передаётся в Posty create_post — повтор джобы после краша не создаст второй пост.
 */
@Table({ tableName: 'posts' })
export class Post extends Model<Post, IPostAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @ForeignKey(() => Clip)
    @Column({ type: DataType.INTEGER, allowNull: false })
    clipId: number;

    @BelongsTo(() => Clip, { onDelete: 'CASCADE' })
    clip: Clip;

    @Column({ type: DataType.STRING, allowNull: false })
    platform: PostPlatformEnum;

    /** id канала в Posty (см. CLAUDE.md). */
    @Column({ type: DataType.STRING, allowNull: false })
    channelId: string;

    @Column({ type: DataType.DATE, allowNull: false })
    scheduledAt: Date;

    @Column({ type: DataType.DATE, allowNull: true })
    postedAt: Date | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: PostStatusEnum.PLANNED })
    status: PostStatusEnum;

    @Column({ type: DataType.UUID, allowNull: false, unique: true })
    idempotencyKey: string;

    @Column({ type: DataType.STRING, allowNull: true })
    postyPostId: string | null;

    /** Когда запись создана в Posty — для лимита ~19–20 записей за 5 минут. */
    @Column({ type: DataType.DATE, allowNull: true })
    postyCreatedAt: Date | null;

    /** Ссылка на вышедший пост — её сабмитим в Content Rewards. */
    @Column({ type: DataType.TEXT, allowNull: true })
    url: string | null;

    /** Итоговая подпись, отправленная в Posty. */
    @Column({ type: DataType.TEXT, allowNull: true })
    caption: string | null;

    /** uuid кампании Content Rewards; null — не кампанийный пост. */
    @Column({ type: DataType.STRING, allowNull: true })
    crCampaignId: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: CrSubmitStatusEnum.NOT_REQUIRED })
    crSubmitStatus: CrSubmitStatusEnum;

    @Column({ type: DataType.DATE, allowNull: true })
    crSubmittedAt: Date | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    lastError: string | null;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    meta: Record<string, any>;

    @HasMany(() => Stat)
    stats: Stat[];
}
