/** Сабмит из API Content Rewards (только нужное аналитике). */
export type CrSubmission = {
    id: string;
    campaignId: string;
    campaignName: string;
    status: string;
    reviewStatus: string;
    platform: string;
    postUrl: string;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    rateCents: number;
    minPayoutCents: number;
    /** Реально выплачено/начислено по payouts; 0, пока выплат нет. */
    paidCents: number;
};
