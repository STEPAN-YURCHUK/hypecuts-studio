/** Что источник уже дал: клипы по стадиям и просмотры (последний снимок по каждому посту). */
export type ScoutTargetStats = {
    clips: number;
    inReview: number;
    posted: number;
    views: number;
    lastClipAt: string | null;
};
