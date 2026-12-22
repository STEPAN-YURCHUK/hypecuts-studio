import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { ScoutTarget } from '../models/scout-target.model';
import { IScoutTargetAttrs } from '../interfaces/scout-target.interface';
import { ScoutTargetStats } from '../types/scout-target-stats.type';

@Injectable()
export class ScoutTargetRepository {
    constructor(@InjectModel(ScoutTarget) private readonly scoutTargetModel: typeof ScoutTarget) {}

    async findAll() {
        return await this.scoutTargetModel.findAll({ order: [['kind', 'DESC'], ['active', 'DESC'], ['createdAt', 'ASC']] });
    }

    async findActive() {
        return await this.scoutTargetModel.findAll({ where: { active: true }, order: [['createdAt', 'ASC']] });
    }

    async findOne(id: number) {
        return await this.scoutTargetModel.findByPk(id);
    }

    /** Тот же канал/игра уже есть? (один стример может быть и на Twitch, и на YouTube — это разные источники) */
    async findSame(data: Pick<IScoutTargetAttrs, 'kind' | 'platform' | 'twitchLogin' | 'youtubeHandle' | 'twitchGame'>) {
        const where =
            data.kind === 'GAME'
                ? { kind: data.kind, twitchGame: data.twitchGame }
                : data.platform === 'YOUTUBE'
                  ? { kind: data.kind, platform: data.platform, youtubeHandle: data.youtubeHandle }
                  : { kind: data.kind, platform: data.platform, twitchLogin: data.twitchLogin };
        return await this.scoutTargetModel.findOne({ where });
    }

    async create(data: IScoutTargetAttrs) {
        return await this.scoutTargetModel.create(data);
    }

    async update(id: number, patch: Partial<IScoutTargetAttrs>) {
        await this.scoutTargetModel.update(patch, { where: { id } });
    }

    async destroy(id: number) {
        await this.scoutTargetModel.destroy({ where: { id } });
    }

    /**
     * Статистика по источникам. Клипы Scout помечены clips.meta.scoutTargetId; старые клипы
     * стримеров (до 12.11, все с Twitch) — по имени стримера.
     */
    async stats(): Promise<Record<number, ScoutTargetStats>> {
        const rows = await this.scoutTargetModel.sequelize.query<any>(
            `SELECT t.id,
                    count(c.id)::int AS clips,
                    count(c.id) FILTER (WHERE c.status = 'IN_REVIEW')::int AS in_review,
                    count(c.id) FILTER (WHERE c.status IN ('POSTED','MEASURED'))::int AS posted,
                    coalesce(sum(v.views), 0)::int AS views,
                    max(c.created_at) AS last_clip_at
             FROM scout_targets t
             LEFT JOIN clips c ON c.campaign_key IS NULL AND (
                 (c.meta->>'scoutTargetId')::int = t.id
                 OR (t.kind = 'STREAMER' AND t.platform = 'TWITCH' AND c.meta->>'scoutTargetId' IS NULL AND lower(c.streamer) = lower(t.title))
             )
             LEFT JOIN LATERAL (
                 SELECT sum(st.views) AS views FROM posts p
                 LEFT JOIN LATERAL (SELECT views FROM stats WHERE post_id = p.id ORDER BY captured_at DESC LIMIT 1) st ON true
                 WHERE p.clip_id = c.id
             ) v ON true
             GROUP BY t.id`,
            { type: QueryTypes.SELECT },
        );
        return Object.fromEntries(
            rows.map((r) => [r.id, { clips: r.clips, inReview: r.in_review, posted: r.posted, views: r.views, lastClipAt: r.last_clip_at }]),
        );
    }
}
