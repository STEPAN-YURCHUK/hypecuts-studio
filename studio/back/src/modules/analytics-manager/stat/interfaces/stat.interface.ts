export interface IStatAttrs {
    postId: number;
    capturedAt: Date;
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    saves?: number;
    earningsCents?: number;
    raw?: Record<string, any>;
}
