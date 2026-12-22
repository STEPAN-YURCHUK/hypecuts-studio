import { CampaignOfferStatusEnum } from '../enums/campaign-offer-status.enum';
import { CampaignOfferConfig } from '../types/campaign-offer-config.type';

export interface ICampaignOfferAttrs {
    crCampaignId: string;
    name: string;
    organization: string | null;
    status: CampaignOfferStatusEnum;
    kind: string | null;
    fit: boolean | null;
    score: number | null;
    reason: string | null;
    data: Record<string, any>;
    config: CampaignOfferConfig | null;
    campaignKey: string | null;
    error: string | null;
    agentRunId: number | null;
}
