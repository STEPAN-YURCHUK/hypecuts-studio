import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { rm } from 'fs/promises';
import { join } from 'path';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CLIP_EVENT, ClipEventPayload } from 'src/shared/events/clip-events.constants';
import { ClipTemplateEnum } from '../enums/clip-template.enum';
import { CreateCandidateInput } from '../types/create-candidate-input.type';
import { UpdateClipInput } from '../types/update-clip-input.type';
import { EDITOR_DEFAULT_WINDOW_SEC } from '../../editor/constants/editor.constants';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { SourceService } from 'src/modules/source-manager/source/services/source.service';
import { ClipErrorService } from '../../clip-error/services/clip-error.service';
import { ClipRepository } from '../repositories/clip.repository';
import { ClipRenderService } from './clip-render.service';
import { STREAMER_URL_DEFAULTS } from '../constants/clip.constants';
import { CreateClipInput } from '../types/create-clip-input.type';
import { CreateClipData } from '../types/create-clip-data.type';
import { FindAllClipsInput } from '../types/find-all-clips-input.type';
import { FindAllClipsData } from '../types/find-all-clips-data.type';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { Transaction } from 'sequelize';

@Injectable()
export class ClipService {
    constructor(
        private readonly databaseService: DatabaseService,
        private readonly renderService: RenderService,
        private readonly sourceService: SourceService,
        private readonly clipErrorService: ClipErrorService,
        private readonly clipRepository: ClipRepository,
        private readonly clipRenderService: ClipRenderService,
        private readonly eventEmitter: EventEmitter2,
    ) {}

    /** Ручное заведение клипа (дашборд/тесты): сразу в очередь рендера. Агентский путь — через Editor. */
    async create(input: CreateClipInput) {
        if (!this.renderService.exists(input.sourcePath)) {
            throw new HttpException('source_file_not_found', HttpStatus.BAD_REQUEST);
        }

        const clip = await this.databaseService.withTransaction({}, async (trx) => {
            const source = await this.sourceService.findOrCreateLocal(
                { localPath: input.sourcePath, streamer: input.streamer },
                trx,
            );
            return await this.clipRepository.create(
                {
                    sourceId: source.id,
                    template: input.template,
                    streamer: input.streamer,
                    game: input.game,
                    startSec: input.startSec,
                    lengthSec: input.lengthSec,
                    hook1: input.hook1,
                    hook2: input.hook2,
                    killTimes: input.killTimes || [],
                    campaignKey: input.campaignKey || null,
                    caption: input.caption || null,
                    youtubeTitle: input.youtubeTitle || null,
                    meta: {
                        streamerUrl: input.streamerUrl || STREAMER_URL_DEFAULTS[input.streamer] || '',
                        ...(input.platformPill ? { platformPill: input.platformPill } : {}),
                        ...(input.sections?.length ? { sections: input.sections } : {}),
                    },
                } satisfies CreateClipData,
                trx,
            );
        });

        // После commit: процессор не должен увидеть джобу раньше строки в базе
        await this.clipRenderService.enqueue(clip);
        return clip;
    }

    /** Кандидат для Editor: только исходник и окно. Момент, хук, подпись выберет агент. */
    async createCandidate(input: CreateCandidateInput) {
        if (!this.renderService.exists(input.sourcePath)) {
            throw new HttpException('source_file_not_found', HttpStatus.BAD_REQUEST);
        }
        const duration = await this.renderService.probeDuration(input.sourcePath);
        const windowStart = Math.min(input.windowStart ?? 0, Math.max(0, duration - 10));
        const windowLength = Math.min(input.windowLength ?? EDITOR_DEFAULT_WINDOW_SEC, duration - windowStart);

        const clip = await this.databaseService.withTransaction({}, async (trx) => {
            const sourceId =
                input.sourceId ?? (await this.sourceService.findOrCreateLocal({ localPath: input.sourcePath, streamer: input.streamer }, trx)).id;
            return await this.clipRepository.create(
                {
                    sourceId,
                    template: ClipTemplateEnum.STREAMER,
                    streamer: input.streamer,
                    game: input.game,
                    designId: input.designId ?? null,
                    startSec: null,
                    lengthSec: null,
                    hook1: null,
                    hook2: null,
                    killTimes: [],
                    campaignKey: input.campaignKey || null,
                    caption: null,
                    youtubeTitle: null,
                    meta: {
                        editor: true,
                        editorStage: 'queued',
                        candidate: { windowStart, windowLength, idea: input.idea || null, vodOffsetSec: input.vodOffsetSec ?? null, momentAtSec: input.momentAtSec ?? null },
                        ...(input.platforms?.length ? { platforms: input.platforms } : {}),
                        ...(input.reeditOf ? { reeditOf: input.reeditOf } : {}),
                        ...(input.layout ? { layout: input.layout } : {}),
                        ...(input.scoutTargetId ? { scoutTargetId: input.scoutTargetId } : {}),
                        ...(input.platformPill ? { platformPill: input.platformPill } : {}),
                        streamerUrl: input.streamerUrl || STREAMER_URL_DEFAULTS[input.streamer] || '',
                    },
                } satisfies CreateClipData,
                trx,
            );
        });
        await this.eventEmitter.emitAsync(CLIP_EVENT.CANDIDATE_CREATED, { clipId: clip.id } satisfies ClipEventPayload);
        return clip;
    }

    /**
     * Правка на модерации. Хук вшит в видео → новая ревизия и перерендер (без QA агента —
     * правил человек). Подпись и заголовок YouTube меняются на месте.
     */
    async update(id: number, input: UpdateClipInput) {
        await this.clipErrorService.checkStatus(id, [ClipStatusEnum.IN_REVIEW]);
        const clip = await this.clipRepository.findOne(id);
        const hookChanged =
            (input.hook1 !== undefined && input.hook1 !== clip.hook1) ||
            (input.hook2 !== undefined && input.hook2 !== clip.hook2) ||
            (input.designId !== undefined && input.designId !== clip.designId);

        const patch = {
            ...(input.caption !== undefined ? { caption: input.caption } : {}),
            ...(input.youtubeTitle !== undefined ? { youtubeTitle: input.youtubeTitle } : {}),
            ...(input.hook1 !== undefined ? { hook1: input.hook1 } : {}),
            ...(input.hook2 !== undefined ? { hook2: input.hook2 } : {}),
            ...(input.designId !== undefined ? { designId: input.designId } : {}),
        };

        if (!hookChanged) {
            await this.clipRepository.transition(id, { from: [ClipStatusEnum.IN_REVIEW], to: ClipStatusEnum.IN_REVIEW, patch });
            return await this.clipRepository.findOne(id);
        }

        const revision = clip.revision + 1;
        await this.clipRepository.transition(id, {
            from: [ClipStatusEnum.IN_REVIEW],
            to: ClipStatusEnum.FOUND,
            patch: { ...patch, revision, filePath: null, meta: { ...clip.meta, skipCheck: true, editorStage: 'rendering' } },
        });
        await this.clipRenderService.enqueue({ id, revision });
        return await this.clipRepository.findOne(id);
    }

    async findAll(input: FindAllClipsInput) {
        const { rows, count } = await this.clipRepository.findAll({
            statuses: input.statuses,
            limit: input.limit,
            offset: input.offset,
            sort: input.sort,
        } satisfies FindAllClipsData);
        return { items: rows, total: count };
    }

    async findOne(id: number) {
        await this.clipErrorService.checkExists(id);
        return await this.clipRepository.findOne(id);
    }

    async videoAbsPath(id: number) {
        const clip = await this.findOne(id);
        if (!clip.filePath || !this.renderService.exists(clip.filePath)) {
            throw new HttpException('clip_video_not_ready', HttpStatus.NOT_FOUND);
        }
        return this.renderService.abs(clip.filePath);
    }

    // --- Для publishing-manager: он ведёт клип дальше APPROVED, но в таблицу клипов не лезет

    async findByStreamers(streamers: string[], limit: number) {
        return await this.clipRepository.findByStreamers(streamers, limit);
    }

    async findApprovedQueue() {
        return await this.clipRepository.findApproved();
    }

    async findOneRaw(id: number) {
        return await this.clipRepository.findOne(id);
    }

    async markScheduled(id: number, transaction: Transaction) {
        return await this.clipRepository.transition(
            id,
            { from: [ClipStatusEnum.APPROVED], to: ClipStatusEnum.SCHEDULED },
            transaction,
        );
    }

    /** Слот сгорел до заливки — клип снова в очередь планировщика. */
    async returnToApproved(id: number, transaction: Transaction) {
        return await this.clipRepository.transition(
            id,
            { from: [ClipStatusEnum.SCHEDULED], to: ClipStatusEnum.APPROVED },
            transaction,
        );
    }

    async markPosted(id: number) {
        return await this.clipRepository.transition(id, { from: [ClipStatusEnum.SCHEDULED], to: ClipStatusEnum.POSTED });
    }

    async patchMeta(id: number, meta: Record<string, any>) {
        await this.clipRepository.patchMeta(id, meta);
    }

    abs(path: string) {
        return this.renderService.abs(path);
    }

    /**
     * Запас для Scout: всё, что выйдет в ближайшие дни или уже в работе —
     * запланированные, одобренные, на модерации и у Editor.
     */
    async stockCount() {
        return await this.clipRepository.countByStatuses([
            ClipStatusEnum.SCHEDULED,
            ClipStatusEnum.APPROVED,
            ClipStatusEnum.IN_REVIEW,
            ClipStatusEnum.FOUND,
            ClipStatusEnum.RENDERED,
            ClipStatusEnum.REJECTED,
        ]);
    }

    /**
     * Покрытие на ближайшие часы: клипы, которые выйдут в этом окне, плюс всё, что ещё не в расписании
     * (модерация, Editor, одобренные). Дальние запланированные не считаются — иначе расписание
     * на неделю вперёд по 2–3 клипа в день выглядит как «запас хватает».
     */
    async coverage(hours: number) {
        const [scheduledSoon, pipeline] = await Promise.all([
            this.clipRepository.countScheduledWithin(hours),
            this.clipRepository.countByStatuses([
                ClipStatusEnum.APPROVED,
                ClipStatusEnum.IN_REVIEW,
                ClipStatusEnum.FOUND,
                ClipStatusEnum.RENDERED,
                ClipStatusEnum.REJECTED,
            ]),
        ]);
        return scheduledSoon + pipeline;
    }

    /** Пост, опубликованный до Studio (импорт истории Posty): клип сразу POSTED, без файла. */
    async createImported(data: { template: ClipTemplateEnum; streamer: string | null; campaignKey: string | null; hook1: string; caption: string; postedAt: Date; status?: ClipStatusEnum }, transaction: Transaction) {
        return await this.clipRepository.createImported(data, transaction);
    }

    /** Снятый с расписания клип — обратно на модерацию (из SCHEDULED или APPROVED). */
    async returnToReview(id: number) {
        const clip = await this.clipRepository.findOne(id);
        const meta = { ...(clip?.meta || {}) };
        delete meta.unscheduling;
        return await this.clipRepository.transition(id, {
            from: [ClipStatusEnum.SCHEDULED, ClipStatusEnum.APPROVED],
            to: ClipStatusEnum.IN_REVIEW,
            patch: { meta },
        });
    }

    /** Удалить клип вместе с его видео и рабочими файлами Editor. Окна Scout чистит CleanupService. */
    async deleteWithFiles(id: number) {
        const clip = await this.clipRepository.findOne(id);
        if (!clip) return;
        if (clip.filePath) {
            await rm(this.renderService.abs(clip.filePath), { force: true });
            await rm(this.renderService.abs(clip.filePath).replace(/\.mp4$/, '.spec.json'), { force: true });
        }
        await rm(this.renderService.abs(join('studio/.data/editor', `clip_${id}`)), { recursive: true, force: true });
        await this.clipRepository.destroy(id);
    }
}
