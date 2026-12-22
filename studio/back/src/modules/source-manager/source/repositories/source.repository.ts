import { jsonSafe } from 'src/shared/utils/json-safe.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { Source } from '../models/source.model';
import { SourceKindEnum } from '../enums/source-kind.enum';
import { SourcePlatformEnum } from '../enums/source-platform.enum';
import { SourceStatusEnum } from '../enums/source-status.enum';
import { FindOrCreateLocalSourceData } from '../types/find-or-create-local-source-data.type';

@Injectable()
export class SourceRepository {
    constructor(@InjectModel(Source) private readonly sourceModel: typeof Source) {}

    async findOrCreateLocal(data: FindOrCreateLocalSourceData, transaction?: Transaction) {
        const [source] = await this.sourceModel.findOrCreate({
            where: { platform: SourcePlatformEnum.LOCAL, localPath: data.localPath },
            defaults: {
                streamer: data.streamer,
                platform: SourcePlatformEnum.LOCAL,
                kind: SourceKindEnum.FILE,
                localPath: data.localPath,
                status: SourceStatusEnum.DOWNLOADED,
            },
            transaction,
        });
        return source;
    }

    async upsertVod(data: { streamer: string; vodId: string; title: string; lengthSeconds: number; createdAt: string; game: string | null; youtube?: boolean }) {
        const platform = data.youtube ? SourcePlatformEnum.YOUTUBE : SourcePlatformEnum.TWITCH;
        const [source] = await this.sourceModel.findOrCreate({
            where: { platform, externalId: data.vodId },
            defaults: {
                streamer: data.streamer,
                platform,
                kind: SourceKindEnum.VOD,
                externalId: data.vodId,
                url: data.youtube ? `https://www.youtube.com/watch?v=${data.vodId.replace(/^yt-/, '')}` : `https://www.twitch.tv/videos/${data.vodId}`,
                title: data.title,
                durationSec: data.lengthSeconds,
                recordedAt: new Date(data.createdAt),
                status: SourceStatusEnum.NEW,
                meta: { game: data.game },
            },
        });
        // Пока VOD записывается (эфир идёт), длина растёт
        if (source.durationSec !== data.lengthSeconds) {
            await source.update({ durationSec: data.lengthSeconds, title: data.title });
        }
        return source;
    }

    async patchMeta(id: number, meta: Record<string, any>, status?: SourceStatusEnum) {
        const source = await this.sourceModel.findByPk(id);
        await source.update({ meta: jsonSafe({ ...source.meta, ...meta }), ...(status ? { status } : {}) });
        return source;
    }

    async findWindowsByVods(vodIds: string[]) {
        if (!vodIds.length) return [];
        return await this.sourceModel.findAll({
            where: { platform: SourcePlatformEnum.TWITCH, kind: SourceKindEnum.WINDOW, meta: { vodId: { [Op.in]: vodIds } } },
        });
    }

    async findOrCreateWindow(data: { streamer: string; vodId: string; startSec: number; lengthSec: number; localPath: string; game: string | null }) {
        const [source] = await this.sourceModel.findOrCreate({
            where: { platform: SourcePlatformEnum.TWITCH, externalId: `${data.vodId}@${Math.round(data.startSec)}` },
            defaults: {
                streamer: data.streamer,
                platform: SourcePlatformEnum.TWITCH,
                kind: SourceKindEnum.WINDOW,
                externalId: `${data.vodId}@${Math.round(data.startSec)}`,
                url: `https://www.twitch.tv/videos/${data.vodId}?t=${Math.round(data.startSec)}s`,
                localPath: data.localPath,
                durationSec: data.lengthSec,
                status: SourceStatusEnum.DOWNLOADED,
                meta: { vodId: data.vodId, startSec: data.startSec, game: data.game },
            },
        });
        return source;
    }

    /** VOD для страницы «Источники»: свежие сверху. */
    async findVods(limit: number) {
        return await this.sourceModel.findAll({
            where: { kind: SourceKindEnum.VOD },
            order: [['recordedAt', 'DESC']],
            limit,
        });
    }
}
