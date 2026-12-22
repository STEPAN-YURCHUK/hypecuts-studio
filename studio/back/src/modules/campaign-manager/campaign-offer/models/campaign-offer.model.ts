import { Column, DataType, Model, Table } from 'sequelize-typescript';
import { ICampaignOfferAttrs } from '../interfaces/campaign-offer.interface';
import { CampaignOfferStatusEnum } from '../enums/campaign-offer-status.enum';
import { CampaignOfferConfig } from '../types/campaign-offer-config.type';

/** Кампания Content Rewards, которую нашёл Scout: оценка, настройка, статус подключения. */
@Table({ tableName: 'campaign_offers' })
export class CampaignOffer extends Model<CampaignOffer, ICampaignOfferAttrs> {
    @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
    id: number;

    @Column({ type: DataType.STRING, allowNull: false, unique: true })
    crCampaignId: string;

    @Column({ type: DataType.STRING, allowNull: false })
    name: string;

    @Column({ type: DataType.STRING, allowNull: true })
    organization: string | null;

    @Column({ type: DataType.STRING, allowNull: false, defaultValue: CampaignOfferStatusEnum.NEW })
    status: CampaignOfferStatusEnum;

    /** footage — монтаж из официального футажа (умеем); streamer — нарезка конкретного стримера; other. */
    @Column({ type: DataType.STRING, allowNull: true })
    kind: string | null;

    @Column({ type: DataType.BOOLEAN, allowNull: true })
    fit: boolean | null;

    /** 0–100: насколько выгодно и подходит. */
    @Column({ type: DataType.INTEGER, allowNull: true })
    score: number | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    reason: string | null;

    @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
    data: Record<string, any>;

    @Column({ type: DataType.JSONB, allowNull: true })
    config: CampaignOfferConfig | null;

    @Column({ type: DataType.STRING, allowNull: true })
    campaignKey: string | null;

    @Column({ type: DataType.TEXT, allowNull: true })
    error: string | null;

    @Column({ type: DataType.INTEGER, allowNull: true })
    agentRunId: number | null;
}
