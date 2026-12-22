/** Настройка кампании, которую предлагает агент (поля как у campaigns). */
export type CampaignOfferConfig = {
    title: string;
    game: string | null;
    header: string | null;
    tagline: string;
    cta: [string, string] | null;
    minSec: number;
    maxSec: number;
    rules: string[];
    keywords: string[];
    platforms: string[];
};
