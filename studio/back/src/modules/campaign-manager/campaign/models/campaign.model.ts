import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { CampaignRates, ICampaignAttrs } from '../interfaces/campaign.interface';

/**
 * Платная кампания Content Rewards: откуда футаж, как монтировать (single / split GOOD-EVIL),
 * правила подписи для Editor, площадки и ставки. Управляется из дашборда (страница «Кампании»).
 */
@Table({ tableName: 'campaigns' })
export class Campaign extends Model<Campaign, ICampaignAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    /** Стабильный ключ (WARZONE_S1) — им помечены клипы кампании (clips.campaign_key). */
    @Column({ type: DataType.STRING, allowNull: false, unique: true })
    key: string;

    @Column({ type: DataType.STRING, allowNull: false })
    title: string;

    /** Выключенная — не получает новых клипов, но уже вышедшие сабмитятся и считаются. */
    @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
    active: boolean;

    /** uuid кампании в Content Rewards — для сабмита. */
    @Column({ type: DataType.STRING, allowNull: true })
    crCampaignId: string | null;

    @Column({ type: DataType.ARRAY(DataType.STRING), allowNull: false, defaultValue: ['TIKTOK', 'INSTAGRAM'] })
    platforms: string[];

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    rates: CampaignRates;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: 'single' })
    layout: 'single' | 'split';

    /** Файлы или папка с официальным футажом, относительно HYPECUTS_HOME. */
    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    sources: { files?: string[]; dir?: string };

    /** Кадров в секунду на обзорных листах (длинный трейлер — реже). */
    @Column({ type: DataType.FLOAT, allowNull: false, defaultValue: 0.5 })
    overviewFps: number;

    /** Пилюля режима игры на клипе (WARZONE) — необязательно. */
    @Column({ type: DataType.STRING, allowNull: true })
    game: string | null;

    @Column({ type: DataType.STRING, allowNull: true })
    header: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: '' })
    tagline: string;

    @Column({ type: DataType.JSONB, allowNull: true })
    labels: [string, string] | null;

    @Column({ type: DataType.JSONB, allowNull: true })
    cta: [string, string] | null;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 15 })
    minSec: number;

    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 30 })
    maxSec: number;

    /** Сколько клипов кампании держать в работе/расписании (утренний крон добирает). */
    @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 3 })
    stock: number;

    /** Правила кампании для Editor (англ.): подпись, хештеги, что нельзя. */
    @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
    rules: string[];

    /** Слова в подписи, по которым импорт из Posty узнаёт пост этой кампании. */
    @Column({ type: DataType.ARRAY(DataType.STRING), allowNull: false, defaultValue: [] })
    keywords: string[];

    @Column({ type: DataType.TEXT, allowNull: true })
    notes: string | null;
}
