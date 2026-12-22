/** Публичные метрики поста; null — площадка не отдаёт (например, просмотры Reels без входа). */
export type PostMetrics = {
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
};
