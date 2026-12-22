/** Кампания Content Rewards из Discover + деталей (только нужное Studio). */
export type CrCampaign = {
    id: string;
    name: string;
    organization: string | null;
    description: string;
    categories: string[];
    platforms: string[];
    /** platform → ставка за 1K и мин/макс выплата, центы */
    payouts: { platform: string; rateCents: number; minPayoutCents: number; maxPayoutCents: number }[];
    budgetCents: number;
    spentPercent: number;
    creators: number;
    requiresApplication: boolean;
    status: string;
    createdAt: string;
    guidelines: string | null;
    rules: Record<string, any> | null;
    requirement: Record<string, any> | null;
    references: { name: string | null; url: string; mediaType: string }[];
};
