/** Пост для аналитики: просмотры null — площадка не отдаёт (IG без входа и без CR). */
export type AnalyticsRow = {
    postId: number;
    clipId: number;
    platform: string;
    url: string;
    postedAt: Date;
    capturedAt: Date | null;
    views: number | null;
    views24h: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    earningsCents: number;
    earningsEstimated: boolean;
    streamer: string | null;
    campaignKey: string | null;
    hook1: string | null;
    hook2: string | null;
    lengthSec: number | null;
    imported: boolean;
};
