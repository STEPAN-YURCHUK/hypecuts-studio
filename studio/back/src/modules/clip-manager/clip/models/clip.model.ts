import { BelongsTo, Column, DataType, ForeignKey, HasMany, Model, Table } from 'sequelize-typescript';
import { IClipAttrs } from '../interfaces/clip.interface';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipTemplateEnum } from '../enums/clip-template.enum';
import { Source } from 'src/modules/source-manager/source/models/source.model';
import { Post } from 'src/modules/publishing-manager/post/models/post.model';

/**
 * Клип: от кандидата (FOUND, есть только source + окно) до опубликованного ролика.
 * Параметры рендера (окно, хук, kill_times) хранятся здесь — перерендер после отказа
 * просто поднимает revision и перезаписывает файл.
 */
@Table({ tableName: 'clips' })
export class Clip extends Model<Clip, IClipAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @ForeignKey(() => Source)
    @Column({ type: DataType.INTEGER, allowNull: true })
    sourceId: number | null;

    @BelongsTo(() => Source, { onDelete: 'SET NULL' })
    source: Source;

    @Column({ type: DataType.STRING, allowNull: false })
    template: ClipTemplateEnum;

    /** Ключ кампании Content Rewards (`WARZONE_S1`, `HOW_TO_GOD`); null — клип стримера. */
    @Column({ type: DataType.STRING, allowNull: true })
    campaignKey: string | null;

    @Column({ type: DataType.STRING, allowNull: true })
    streamer: string | null;

    /** Дизайн оболочки (страница «Дизайны»); null — HypeCuts Classic. */
    @Column({ type: DataType.INTEGER, allowNull: true })
    designId: number | null;

    /** WARZONE | DMZ — пилюля режима на панели. */
    @Column({ type: DataType.STRING, allowNull: true })
    game: string | null;

    @Column({ type: DataType.FLOAT, allowNull: true })
    startSec: number | null;

    @Column({ type: DataType.FLOAT, allowNull: true })
    lengthSec: number | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    hook1: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    hook2: string | null;

    /** Секунды от начала клипа: счётчик киллов и зум. */
    @Column({ type: DataType.ARRAY(DataType.FLOAT), allowNull: false, defaultValue: [] })
    killTimes: number[];

    /** Подпись поста (TikTok/IG) — одна на клип, площадочные отличия добавляет Publisher. */
    @Column({ type: DataType.TEXT, allowNull: true })
    caption: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    youtubeTitle: string | null;

    /** Готовый mp4 относительно HYPECUTS_HOME. */
    @Column({ type: DataType.TEXT, allowNull: true })
    filePath: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: ClipStatusEnum.FOUND })
    status: ClipStatusEnum;

    /** Последний комментарий модератора при отказе — Editor читает его при переделке. */
    @Column({ type: DataType.TEXT, allowNull: true })
    reviewComment: string | null;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    revision: number;

    /** Почему агент выбрал этот момент/хук — показывается на модерации. */
    @Column({ type: DataType.TEXT, allowNull: true })
    agentNotes: string | null;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    meta: Record<string, any>;

    @HasMany(() => Post)
    posts: Post[];
}
