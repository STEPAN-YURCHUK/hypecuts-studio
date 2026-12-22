export type CampaignRates = Partial<Record<'TIKTOK' | 'INSTAGRAM' | 'YOUTUBE', { cpmCents: number; minPayoutCents: number }>>;

export interface ICampaignAttrs {
    key: string;
    title: string;
    active?: boolean;
    crCampaignId?: string | null;
    platforms?: string[];
    rates?: CampaignRates;
    layout?: 'single' | 'split';
    sources?: { files?: string[]; dir?: string };
    overviewFps?: number;
    game?: string | null;
    header?: string | null;
    tagline?: string;
    labels?: [string, string] | null;
    cta?: [string, string] | null;
    minSec?: number;
    maxSec?: number;
    stock?: number;
    rules?: string[];
    keywords?: string[];
    notes?: string | null;
}
