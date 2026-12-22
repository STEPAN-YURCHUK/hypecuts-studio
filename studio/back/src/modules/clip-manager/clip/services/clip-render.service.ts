import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Job } from 'bull';
import { MechJobRegistryService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-job-registry.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { CLIP_EVENT, ClipEventPayload } from 'src/shared/events/clip-events.constants';
import { ClipRepository } from '../repositories/clip.repository';
import { Clip } from '../models/clip.model';
import { DesignService } from '../../design/services/design.service';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipTemplateEnum } from '../enums/clip-template.enum';
import { CLIP_OUTPUT_DIR } from '../constants/clip.constants';
import { RenderClipJob } from '../types/render-clip-job.type';

/**
 * Рендер клипа в очереди mech. Рендерится только из FOUND; файл `c<id>_r<revision>.mp4` —
 * если он уже на диске (краш после рендера, до записи в базу), рендер не повторяется.
 */
@Injectable()
export class ClipRenderService implements OnModuleInit {
    private readonly logger = new Logger(ClipRenderService.name);

    constructor(
        private readonly mechJobRegistryService: MechJobRegistryService,
        private readonly mechQueueService: MechQueueService,
        private readonly renderService: RenderService,
        private readonly telegramService: TelegramService,
        private readonly clipRepository: ClipRepository,
        private readonly eventEmitter: EventEmitter2,
        private readonly designService: DesignService,
    ) {}

    onModuleInit() {
        this.mechJobRegistryService.register(MECH_JOB.RENDER_CLIP, (data: RenderClipJob, job) => this.handle(data, job));
    }

    async enqueue(clip: Pick<Clip, 'id' | 'revision'>) {
        await this.mechQueueService.enqueue<RenderClipJob>(
            MECH_JOB.RENDER_CLIP,
            { clipId: clip.id, revision: clip.revision },
            // Зависание/сбой ffmpeg — одна повторная попытка через 20 с
            { jobId: `render-${clip.id}-r${clip.revision}`, attempts: 2, backoffMs: 20_000 },
        );
    }

    outPath(clip: Clip) {
        const folder = (clip.streamer || clip.campaignKey || 'misc').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
        return `${CLIP_OUTPUT_DIR}/${folder}/c${clip.id}_r${clip.revision}.mp4`;
    }

    private async handle(data: RenderClipJob, job: Job<RenderClipJob>) {
        const clip = await this.clipRepository.findOne(data.clipId);
        if (!clip || clip.revision !== data.revision || clip.status !== ClipStatusEnum.FOUND) {
            // Устаревшая джоба: клип уже отрендерен, переделан или удалён
            return { skipped: true };
        }

        const outPath = this.outPath(clip);
        try {
            const render = this.renderService.exists(outPath)
                ? { outPath, durationSec: await this.renderService.probeDuration(outPath), renderMs: 0, log: 'reused existing file' }
                : await this.render(clip, outPath);

            await this.clipRepository.transition(clip.id, {
                from: [ClipStatusEnum.FOUND],
                to: ClipStatusEnum.RENDERED,
                patch: {
                    filePath: outPath,
                    meta: { ...clip.meta, render: { durationSec: render.durationSec, renderMs: render.renderMs, log: render.log, at: new Date() } },
                },
            });
            await this.eventEmitter.emitAsync(CLIP_EVENT.RENDERED, { clipId: clip.id } satisfies ClipEventPayload);
            return render;
        } catch (error) {
            const final = job.attemptsMade + 1 >= (job.opts.attempts || 1);
            if (final) {
                await this.clipRepository.transition(clip.id, {
                    from: [ClipStatusEnum.FOUND],
                    to: ClipStatusEnum.FAILED,
                    patch: { meta: { ...clip.meta, renderError: String(error.message).slice(0, 2000) } },
                });
                await this.telegramService.notify(
                    `🔴 Рендер клипа #${clip.id} упал\n<code>${escapeHtml(String(error.message).slice(0, 600))}</code>`,
                );
            }
            throw error;
        }
    }

    private async render(clip: Clip, outPath: string) {
        if (clip.template === ClipTemplateEnum.CAMPAIGN) {
            if (!clip.meta?.campaignSpec) throw new Error(`campaign clip #${clip.id} has no spec`);
            return await this.renderService.renderCampaignClip(clip.meta.campaignSpec, outPath);
        }
        const sourcePath = (await clip.$get('source'))?.localPath;
        if (!sourcePath) {
            throw new Error(`clip #${clip.id} has no source file`);
        }
        if (clip.template === ClipTemplateEnum.SETTINGS) {
            return await this.renderService.renderSettingsClip({
                sourcePath,
                startSec: clip.startSec,
                lengthSec: clip.lengthSec,
                hook1: clip.hook1,
                hook2: clip.hook2,
                sections: clip.meta.sections || [],
                streamer: clip.streamer,
                streamerUrl: clip.meta.streamerUrl,
                outPath,
            });
        }
        const params = {
            sourcePath,
            startSec: clip.startSec,
            lengthSec: clip.lengthSec,
            hook1: clip.hook1,
            hook2: clip.hook2,
            killTimes: clip.killTimes,
            game: clip.game,
            streamer: clip.streamer,
            streamerUrl: clip.meta.streamerUrl,
            platformPill: clip.meta.platformPill,
            // meta.layout (не meta.render — туда пишется отчёт о рендере)
            cam: clip.meta.layout?.cam,
            delogo: clip.meta.layout?.delogo,
            outPath,
        };
        // Свой дизайн клипа (страница «Дизайны»); без него или Classic — утверждённый clip_v3.py
        const design = clip.designId ? await this.designService.findOne(clip.designId).catch(() => null) : null;
        if (design && design.renderer === 'design') return await this.renderService.renderDesignClip({ ...params, spec: design.spec });
        return await this.renderService.renderStreamerClip(params);
    }
}
