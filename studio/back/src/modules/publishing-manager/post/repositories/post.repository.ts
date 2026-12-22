import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { Post } from '../models/post.model';
import { PostStatusEnum } from '../enums/post-status.enum';
import { CrSubmitStatusEnum } from '../enums/cr-submit-status.enum';
import { CrTransitionData } from '../types/cr-transition-data.type';
import { CreatePostData } from '../types/create-post-data.type';
import { IPostAttrs } from '../interfaces/post.interface';
import { FindAllPostsData } from '../types/find-all-posts-data.type';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';

@Injectable()
export class PostRepository {
    constructor(@InjectModel(Post) private readonly postModel: typeof Post) {}

    async findOne(id: number, transaction?: Transaction) {
        return await this.postModel.findByPk(id, { transaction });
    }

    /** Вышедшие кампанийные посты, которые ещё ждут сабмита. */
    async findPendingCrSubmits() {
        return await this.postModel.findAll({
            where: {
                status: PostStatusEnum.POSTED,
                crSubmitStatus: CrSubmitStatusEnum.PENDING,
                postedAt: { [Op.ne]: null },
            },
            order: [['postedAt', 'ASC']],
        });
    }

    async transitionCr(id: number, data: CrTransitionData, transaction?: Transaction) {
        const [count] = await this.postModel.update(
            { ...(data.patch || {}), crSubmitStatus: data.to },
            { where: { id, crSubmitStatus: { [Op.in]: data.from } }, transaction },
        );
        return count > 0;
    }

    async createMany(data: CreatePostData[], transaction: Transaction) {
        return await this.postModel.bulkCreate(
            data.map((d) => ({ ...d, status: PostStatusEnum.PLANNED })),
            { transaction },
        );
    }

    /** Посты PLANNED, созданные дольше olderThanMs назад, — заливка в Posty не случилась. */
    async findStuckPlanned(olderThanMs: number) {
        return await this.postModel.findAll({
            where: { status: PostStatusEnum.PLANNED, postyPostId: null, createdAt: { [Op.lt]: new Date(Date.now() - olderThanMs) } },
            order: [['scheduledAt', 'ASC']],
        });
    }

    async findByClip(clipId: number, transaction?: Transaction) {
        return await this.postModel.findAll({ where: { clipId }, order: [['id', 'ASC']], transaction });
    }

    /** Неотменённые посты окна: площадка, время, клип — для дневных лимитов площадок. */
    async findPlatformTimes(from: Date, to: Date) {
        return await this.postModel.findAll({
            attributes: ['platform', 'scheduledAt', 'clipId'],
            where: { scheduledAt: { [Op.between]: [from, to] }, status: { [Op.notIn]: [PostStatusEnum.CANCELLED] } },
        });
    }

    /** Время всех неотменённых постов окна — для интервала между постами. */
    async findTakenTimes(from: Date, to: Date) {
        const rows = await this.postModel.findAll({
            attributes: ['scheduledAt'],
            where: { scheduledAt: { [Op.between]: [from, to] }, status: { [Op.notIn]: [PostStatusEnum.CANCELLED] } },
            group: ['scheduledAt'],
        });
        return rows.map((r) => r.scheduledAt.getTime());
    }

    /** Занятые слоты: всё, что не отменено, в окне [from, to]. */
    async findTakenSlots(from: Date, to: Date) {
        const rows = await this.postModel.findAll({
            attributes: ['scheduledAt'],
            where: {
                scheduledAt: { [Op.between]: [from, to] },
                status: { [Op.notIn]: [PostStatusEnum.CANCELLED] },
            },
            group: ['scheduledAt'],
        });
        return new Set(rows.map((r) => r.scheduledAt.toISOString()));
    }

    /** Сколько записей создано в Posty за окно — для лимита ~19–20 за 5 минут. */
    async countPostyCreatedSince(since: Date) {
        return await this.postModel.count({ where: { postyCreatedAt: { [Op.gte]: since } } });
    }

    async update(id: number, patch: Partial<IPostAttrs>, transaction?: Transaction) {
        await this.postModel.update(patch, { where: { id }, transaction });
    }

    /** Неудавшиеся/незалитые посты клипа → CANCELLED (Guardian перед перепланированием). */
    async cancelUnpublished(clipId: number, transaction: Transaction) {
        await this.postModel.update(
            { status: PostStatusEnum.CANCELLED },
            { where: { clipId, status: { [Op.in]: [PostStatusEnum.FAILED, PostStatusEnum.PLANNED] } }, transaction },
        );
    }

    async findFailedSince(since: Date) {
        return await this.postModel.findAll({ where: { status: PostStatusEnum.FAILED, updatedAt: { [Op.gte]: since } } });
    }

    async findCrProblemsSince(since: Date) {
        return await this.postModel.findAll({
            where: { crSubmitStatus: { [Op.in]: ['MISSED', 'FAILED'] }, updatedAt: { [Op.gte]: since } },
        });
    }

    async destroyPlanned(clipId: number, transaction: Transaction) {
        await this.postModel.destroy({ where: { clipId, status: PostStatusEnum.PLANNED }, transaction });
    }

    /** Календарь: посты окна вместе с краткой карточкой клипа. */
    async findAll(data: FindAllPostsData) {
        return await this.postModel.findAll({
            where: { scheduledAt: { [Op.between]: [data.from, data.to] } },
            include: [
                {
                    model: Clip,
                    attributes: ['id', 'hook1', 'hook2', 'streamer', 'campaignKey', 'status', 'game'],
                },
            ],
            order: [['scheduledAt', 'ASC'], ['id', 'ASC']],
        });
    }

    /** Страница «Задачи»: ещё не вышедшие посты до `to` (включая просроченные) с карточкой клипа. */
    async findUpcoming(to: Date) {
        return await this.postModel.findAll({
            where: {
                status: { [Op.in]: [PostStatusEnum.PLANNED, PostStatusEnum.UPLOADING, PostStatusEnum.SCHEDULED] },
                scheduledAt: { [Op.lte]: to },
            },
            include: [{ model: Clip, attributes: ['id', 'hook1', 'streamer', 'campaignKey'] }],
            order: [['scheduledAt', 'ASC'], ['id', 'ASC']],
            limit: 60,
        });
    }

    /** Запланированные посты, время которых прошло (в окне [from, to]) — к пакетной проверке выхода. */
    async findDueScheduled(from: Date, to: Date) {
        return await this.postModel.findAll({
            where: { status: PostStatusEnum.SCHEDULED, scheduledAt: { [Op.between]: [from, to] } },
            order: [['scheduledAt', 'ASC']],
        });
    }

    /** Вышедшие за окно [from, to) — для утренней сводки. */
    async findPostedBetween(from: Date, to: Date) {
        return await this.postModel.findAll({
            where: { status: PostStatusEnum.POSTED, postedAt: { [Op.gte]: from, [Op.lt]: to } },
            include: [{ model: Clip, attributes: ['id', 'hook1', 'streamer', 'campaignKey'] }],
            order: [['postedAt', 'ASC']],
        });
    }

    async findByUrl(url: string) {
        return await this.postModel.findOne({ where: { url } });
    }

    async findByPostyIds(ids: string[]) {
        if (!ids.length) return [];
        return await this.postModel.findAll({ where: { postyPostId: { [Op.in]: ids } } });
    }

    async createImported(data: Partial<IPostAttrs>[], transaction: Transaction) {
        return await this.postModel.bulkCreate(data as IPostAttrs[], { transaction });
    }

    /** Вышедшие посты с ссылкой — для сбора статистики. */
    async findPostedSince(since: Date) {
        return await this.postModel.findAll({
            where: { status: PostStatusEnum.POSTED, url: { [Op.ne]: null }, postedAt: { [Op.gte]: since } },
            include: [{ model: Clip }],
            order: [['postedAt', 'DESC']],
        });
    }
}
