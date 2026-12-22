import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { IScoutTargetAttrs } from '../interfaces/scout-target.interface';
import { ScoutTargetKindEnum } from '../enums/scout-target-kind.enum';
import { ScoutTargetPlatformEnum } from '../enums/scout-target-platform.enum';

/** Кого и что смотрит Scout: стример Twitch или игра (категория Twitch). Управляется со страницы «Источники». */
@Table({ tableName: 'scout_targets' })
export class ScoutTarget extends Model<ScoutTarget, IScoutTargetAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false })
    kind: ScoutTargetKindEnum;

    /** TWITCH | YOUTUBE — где стримит стример. */
    @Column({ type: DataType.STRING, allowNull: false, defaultValue: ScoutTargetPlatformEnum.TWITCH })
    platform: ScoutTargetPlatformEnum;

    /** YouTube: @handle канала (без @). */
    @Column({ type: DataType.STRING, allowNull: true })
    youtubeHandle: string | null;

    /** Ник стримера (на панели клипа) или название игры. */
    @Column({ type: DataType.STRING, allowNull: false })
    title: string;

    @Column({ type: DataType.STRING, allowNull: true })
    twitchLogin: string | null;

    /** Категория Twitch (точное имя, «Grand Theft Auto VI»). */
    @Column({ type: DataType.STRING, allowNull: true })
    twitchGame: string | null;

    /** Стример: только VOD этих игр (подстрока, без регистра); пусто — любые. */
    @Column({ type: DataType.ARRAY(DataType.STRING), allowNull: false, defaultValue: [] })
    gameFilter: string[];

    /** Пилюля игры на клипе (GTA VI); null — WARZONE/DMZ по игре VOD. */
    @Column({ type: DataType.STRING, allowNull: true })
    label: string | null;

    /** Игра: брать клипы не меньше стольких просмотров. */
    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
    minViews: number;

    @Column({ type: DataType.ARRAY(DataType.STRING), allowNull: false, defaultValue: ['EN'] })
    languages: string[];

    /** Вебка "w:h:x:y" (1920x1080); null — Studio найдёт сама по лицу. */
    @Column({ type: DataType.STRING, allowNull: true })
    cam: string | null;

    /** Затирка вшитых субтитров "x:y:w:h"; null — не затирать. */
    @Column({ type: DataType.STRING, allowNull: true })
    delogo: string | null;

    @Column({ type: DataType.STRING, allowNull: true })
    imageUrl: string | null;

    @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
    active: boolean;

    @Column({ type: DataType.TEXT, allowNull: true })
    notes: string | null;

    /** Свой дизайн клипов этого источника; null — дизайн по умолчанию. */
    @Column({ type: DataType.INTEGER, allowNull: true })
    designId: number | null;
}
