import { Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { ISourceAttrs } from '../interfaces/source.interface';
import { SourceKindEnum } from '../enums/source-kind.enum';
import { SourcePlatformEnum } from '../enums/source-platform.enum';
import { SourceStatusEnum } from '../enums/source-status.enum';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';

/** Исходник: VOD/клип стримера или локальный файл. Один и тот же VOD не заводится дважды (platform + external_id). */
@Table({ tableName: 'sources' })
export class Source extends Model<Source, ISourceAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    streamer: string;

    @Column({ type: DataType.STRING, allowNull: false })
    platform: SourcePlatformEnum;

    @Column({ type: DataType.STRING, allowNull: false })
    kind: SourceKindEnum;

    /** id VOD/клипа на площадке; null у локальных файлов. */
    @Column({ type: DataType.STRING, allowNull: true })
    externalId: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    url: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    title: string | null;

    /** Путь относительно HYPECUTS_HOME, например `исходники/joewo/fresh/w_6650.ts`. */
    @Column({ type: DataType.TEXT, allowNull: true })
    localPath: string | null;

    @Column({ type: DataType.FLOAT, allowNull: true })
    durationSec: number | null;

    /** Когда шёл стрим — Scout берёт только свежие. */
    @Column({ type: DataType.DATE, allowNull: true })
    recordedAt: Date | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: SourceStatusEnum.NEW })
    status: SourceStatusEnum;

    /** Пики чата, транскрипт, данные GQL — всё, что Scout нашёл, но не требует колонок. */
    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    meta: Record<string, any>;

    @HasMany(() => Clip)
    clips: Clip[];
}
