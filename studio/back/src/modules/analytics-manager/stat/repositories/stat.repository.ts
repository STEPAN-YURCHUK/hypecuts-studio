import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Stat } from '../models/stat.model';
import { IStatAttrs } from '../interfaces/stat.interface';

/** Строка «пост + последний снимок метрик + клип» — основа аналитики. */
export type PostWithLatestStat = {
    postId: number;
    clipId: number;
    platform: string;
    url: string;
    postedAt: Date;
    capturedAt: Date | null;
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    earningsCents: number | null;
    raw: Record<string, any> | null;
    streamer: string | null;
    campaignKey: string | null;
    hook1: string | null;
    hook2: string | null;
    lengthSec: number | null;
    imported: boolean;
};

@Injectable()
export class StatRepository {
    constructor(@InjectModel(Stat) private readonly statModel: typeof Stat) {}

    async create(data: IStatAttrs) {
        return await this.statModel.create(data);
    }

    /** Когда последний раз снимали метрики каждого поста. */
    async lastCaptured(postIds: number[]): Promise<Map<number, Date>> {
        if (!postIds.length) return new Map();
        const rows = await this.statModel.sequelize.query<{ post_id: number; at: Date }>(
            'SELECT post_id, max(captured_at) AS at FROM stats WHERE post_id IN (:ids) GROUP BY post_id',
            { replacements: { ids: postIds }, type: QueryTypes.SELECT },
        );
        return new Map(rows.map((r) => [r.post_id, new Date(r.at)]));
    }

    /** Вышедшие посты окна с ПОСЛЕДНИМ снимком (DISTINCT ON) и полями клипа. */
    async postsWithLatest(since: Date): Promise<PostWithLatestStat[]> {
        return await this.statModel.sequelize.query<PostWithLatestStat>(
            `SELECT p.id AS "postId", p.clip_id AS "clipId", p.platform, p.url, p.posted_at AS "postedAt",
                    s.captured_at AS "capturedAt", s.views, s.likes, s.comments, s.shares, s.earnings_cents AS "earningsCents", s.raw,
                    c.streamer, c.campaign_key AS "campaignKey", c.hook1, c.hook2, c.length_sec AS "lengthSec",
                    COALESCE((p.meta->>'imported')::boolean, false) AS imported
             FROM posts p
             JOIN clips c ON c.id = p.clip_id
             LEFT JOIN LATERAL (
                 SELECT * FROM stats st WHERE st.post_id = p.id ORDER BY st.captured_at DESC LIMIT 1
             ) s ON true
             WHERE p.status = 'POSTED' AND p.posted_at >= :since
             ORDER BY p.posted_at DESC, p.id`,
            { replacements: { since }, type: QueryTypes.SELECT },
        );
    }

    /** Просмотры поста через ~24 ч после выхода — честное сравнение старых и новых постов. */
    async views24h(postIds: number[]): Promise<Map<number, number>> {
        if (!postIds.length) return new Map();
        const rows = await this.statModel.sequelize.query<{ post_id: number; views: number }>(
            `SELECT DISTINCT ON (st.post_id) st.post_id, st.views
             FROM stats st JOIN posts p ON p.id = st.post_id
             WHERE st.post_id IN (:ids) AND st.captured_at <= p.posted_at + interval '30 hours'
             ORDER BY st.post_id, st.captured_at DESC`,
            { replacements: { ids: postIds }, type: QueryTypes.SELECT },
        );
        return new Map(rows.map((r) => [r.post_id, r.views]));
    }
}
