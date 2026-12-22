import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Order, Transaction, WhereOptions, literal } from 'sequelize';
import { ClipSortEnum } from '../enums/clip-sort.enum';
import { Clip } from '../models/clip.model';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipTemplateEnum } from '../enums/clip-template.enum';
import { CreateClipData } from '../types/create-clip-data.type';
import { FindAllClipsData } from '../types/find-all-clips-data.type';
import { TransitionClipData } from '../types/transition-clip-data.type';

@Injectable()
export class ClipRepository {
    constructor(@InjectModel(Clip) private readonly clipModel: typeof Clip) {}

    async create(data: CreateClipData, transaction: Transaction) {
        return await this.clipModel.create({ ...data, status: ClipStatusEnum.FOUND }, { transaction });
    }

    async findOne(id: number, transaction?: Transaction) {
        return await this.clipModel.findByPk(id, { transaction });
    }

    async findAll(data: FindAllClipsData) {
        const where: WhereOptions<Clip> = data.statuses?.length ? { status: { [Op.in]: data.statuses } } : {};
        return await this.clipModel.findAndCountAll({
            where,
            order: this.orderFor(data.sort),
            limit: data.limit,
            offset: data.offset,
        });
    }

    /** Порядок списка: по выходу постов, а не по updatedAt — иначе любая правка перемешивает список. */
    private orderFor(sort?: ClipSortEnum): Order {
        if (sort === ClipSortEnum.SCHEDULE) {
            return [
                [literal(`(SELECT MIN(p.scheduled_at) FROM posts p WHERE p.clip_id = "Clip"."id" AND p.status <> 'CANCELLED')`), 'ASC NULLS LAST'],
                ['id', 'ASC'],
            ];
        }
        if (sort === ClipSortEnum.POSTED) {
            return [
                [literal(`(SELECT MAX(COALESCE(p.posted_at, p.scheduled_at)) FROM posts p WHERE p.clip_id = "Clip"."id" AND p.status <> 'CANCELLED')`), 'DESC NULLS LAST'],
                ['id', 'DESC'],
            ];
        }
        return [['id', 'DESC']];
    }

    /** UPDATE ... WHERE status IN (from) — возвращает true, если переход случился. */
    async transition(id: number, data: TransitionClipData, transaction?: Transaction) {
        const [count] = await this.clipModel.update(
            { ...(data.patch || {}), status: data.to },
            { where: { id, status: { [Op.in]: data.from } }, transaction },
        );
        return count > 0;
    }

    async patchMeta(id: number, meta: Record<string, any>, transaction?: Transaction) {
        const clip = await this.clipModel.findByPk(id, { transaction });
        await clip.update({ meta: { ...clip.meta, ...meta } }, { transaction });
    }

    /** Одобренные в порядке одобрения (updated_at ставится переходом в APPROVED). */
    async findApproved() {
        return await this.clipModel.findAll({
            where: { status: ClipStatusEnum.APPROVED },
            order: [['updatedAt', 'ASC']],
        });
    }

    /** Клипы, застрявшие в работе: статус не менялся дольше `olderThan`. */
    async findStuck(statuses: ClipStatusEnum[], olderThan: Date) {
        return await this.clipModel.findAll({ where: { status: { [Op.in]: statuses }, updatedAt: { [Op.lt]: olderThan } } });
    }

    /** Кандидат клипа кампании: только кампания и подсказка — сцены выберет Editor. */
    async createCampaignCandidate(data: { campaignKey: string; idea: string | null; game?: string | null }, transaction: Transaction) {
        return await this.clipModel.create(
            {
                template: ClipTemplateEnum.CAMPAIGN,
                campaignKey: data.campaignKey,
                game: data.game || null,
                status: ClipStatusEnum.FOUND,
                meta: { editor: true, campaign: true, editorStage: 'queued', ...(data.idea ? { idea: data.idea } : {}) },
            },
            { transaction },
        );
    }

    async countCampaign(campaignKey: string, statuses: ClipStatusEnum[]) {
        return await this.clipModel.count({ where: { campaignKey, template: ClipTemplateEnum.CAMPAIGN, status: { [Op.in]: statuses } } });
    }

    /** Клипы кампании (свежие сверху) — чтобы Editor не повторял сцены. */
    /** Наши клипы этих стримеров (кроме упавших) — Scout сверяется, чтобы не брать тот же момент второй раз. */
    async findByStreamers(streamers: string[], limit: number) {
        if (!streamers.length) return [];
        return await this.clipModel.findAll({
            where: { streamer: { [Op.iLike]: { [Op.any]: streamers } } as any, status: { [Op.ne]: ClipStatusEnum.FAILED } },
            include: [{ association: 'source', attributes: ['meta', 'platform'], required: false }],
            order: [['createdAt', 'DESC']],
            limit,
        });
    }

    async findCampaignClips(campaignKey: string, limit: number) {
        return await this.clipModel.findAll({ where: { campaignKey, template: ClipTemplateEnum.CAMPAIGN }, order: [['createdAt', 'DESC']], limit });
    }

    /** Клип по id сообщения модерации в Telegram (ответ на видео = вопрос к Editor). */
    async findByTelegramReviewMessage(messageId: number) {
        return await this.clipModel.findOne({ where: { meta: { telegramReviewMessageId: messageId } } as any });
    }

    /** Удалить клип (посты, статистика, вопросы — каскадом). */
    async destroy(id: number) {
        await this.clipModel.destroy({ where: { id } });
    }

    /** Сколько запланированных клипов выходит в ближайшие `hours` часов (по первому посту). */
    async countScheduledWithin(hours: number) {
        return await this.clipModel.count({
            where: {
                status: ClipStatusEnum.SCHEDULED,
                id: { [Op.in]: literal(`(SELECT p.clip_id FROM posts p WHERE p.status <> 'CANCELLED' AND p.scheduled_at BETWEEN now() AND now() + interval '${Math.round(hours)} hours')`) },
            },
        });
    }

    async countByStatuses(statuses: ClipStatusEnum[]) {
        return await this.clipModel.count({ where: { status: { [Op.in]: statuses } } });
    }

    async createImported(data: { template: any; streamer: string | null; campaignKey: string | null; hook1: string; caption: string; postedAt: Date; status?: ClipStatusEnum }, transaction: Transaction) {
        return await this.clipModel.create(
            {
                template: data.template,
                streamer: data.streamer,
                campaignKey: data.campaignKey,
                hook1: data.hook1,
                caption: data.caption,
                status: data.status || ClipStatusEnum.POSTED,
                meta: { imported: true, importedPostedAt: data.postedAt },
            },
            { transaction },
        );
    }
}
