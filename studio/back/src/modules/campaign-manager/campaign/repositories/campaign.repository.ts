import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Campaign } from '../models/campaign.model';
import { ICampaignAttrs } from '../interfaces/campaign.interface';
import { CampaignStats } from '../types/campaign-stats.type';

@Injectable()
export class CampaignRepository {
    constructor(@InjectModel(Campaign) private readonly campaignModel: typeof Campaign) {}

    async findAll() {
        return await this.campaignModel.findAll({ order: [['active', 'DESC'], ['createdAt', 'ASC']] });
    }

    async findByKey(key: string) {
        return await this.campaignModel.findOne({ where: { key } });
    }

    async findOne(id: number) {
        return await this.campaignModel.findByPk(id);
    }

    async create(data: ICampaignAttrs) {
        return await this.campaignModel.create(data);
    }

    async update(id: number, patch: Partial<ICampaignAttrs>) {
        await this.campaignModel.update(patch, { where: { id } });
    }

    async destroy(id: number) {
        await this.campaignModel.destroy({ where: { id } });
    }

    /**
     * Цифры по кампаниям одним запросом: клипы по статусам, просмотры и заработок по последнему снимку.
     * Свой SQL по clips/posts/stats — чтобы модуль кампаний не зависел от clip-manager (тот зависит от него).
     */
    async stats(): Promise<Record<string, CampaignStats>> {
        const rows = await this.campaignModel.sequelize.query<any>(
            `SELECT c.campaign_key AS key,
                    count(*) FILTER (WHERE c.status IN ('FOUND','RENDERED','REJECTED'))::int AS in_work,
                    count(*) FILTER (WHERE c.status = 'IN_REVIEW')::int AS in_review,
                    count(*) FILTER (WHERE c.status IN ('APPROVED','SCHEDULED'))::int AS scheduled,
                    count(*) FILTER (WHERE c.status IN ('POSTED','MEASURED'))::int AS posted,
                    coalesce(sum(s.views), 0)::int AS views,
                    coalesce(sum(s.earnings_cents), 0)::int AS earnings
             FROM clips c
             LEFT JOIN LATERAL (
                 SELECT sum(st.views) AS views, sum(st.earnings_cents) AS earnings_cents FROM posts p
                 LEFT JOIN LATERAL (SELECT views, earnings_cents FROM stats WHERE post_id = p.id ORDER BY captured_at DESC LIMIT 1) st ON true
                 WHERE p.clip_id = c.id
             ) s ON true
             WHERE c.campaign_key IS NOT NULL
             GROUP BY c.campaign_key`,
            { type: QueryTypes.SELECT },
        );
        return Object.fromEntries(
            rows.map((r) => [r.key, { inWork: r.in_work, inReview: r.in_review, scheduled: r.scheduled, posted: r.posted, views: r.views, earningsCents: r.earnings }]),
        );
    }

    async countClips(key: string) {
        const [row] = await this.campaignModel.sequelize.query<{ n: number }>('SELECT count(*)::int AS n FROM clips WHERE campaign_key = :key', {
            replacements: { key },
            type: QueryTypes.SELECT,
        });
        return row?.n || 0;
    }
}
