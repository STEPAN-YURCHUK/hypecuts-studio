import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/sequelize';
import { Cron } from '@nestjs/schedule';
import { rm, stat } from 'fs/promises';
import { join, resolve, sep } from 'path';
import { Op } from 'sequelize';
import { Source } from '../../source/models/source.model';
import { SourceKindEnum } from '../../source/enums/source-kind.enum';
import { SourceStatusEnum } from '../../source/enums/source-status.enum';
import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const DAY = 86400_000;

/**
 * Ночная чистка диска (~150 МБ на окно Scout). Удаляет ТОЛЬКО файлы, которые завёл Studio:
 * окна Scout (sources.kind = WINDOW, путь внутри исходники/<login>/scout/) и рабочие папки Editor.
 * Ручные исходники и готовые клипы (клипы/) не трогает.
 *
 * Окно удаляется, когда все его клипы закончили путь: отброшены > 2 дней назад
 * или вышли/измерены > 7 дней назад.
 */
@Injectable()
export class CleanupService {
    private readonly logger = new Logger(CleanupService.name);
    private readonly home: string;

    constructor(
        private readonly configService: ConfigService,
        @InjectModel(Source) private readonly sourceModel: typeof Source,
        @InjectModel(Clip) private readonly clipModel: typeof Clip,
    ) {
        this.home = configService.get<string>('HYPECUTS_HOME');
    }

    @Cron('30 4 * * *', { name: CRON_TASK.CLEANUP, timeZone: 'Europe/Kiev' })
    async run() {
        const windows = await this.sourceModel.findAll({
            where: { kind: SourceKindEnum.WINDOW, status: { [Op.ne]: SourceStatusEnum.DISCARDED } },
            include: [{ model: Clip }],
        });

        let freed = 0;
        let removed = 0;
        for (const window of windows) {
            if (!window.clips.length || !window.clips.every((c) => this.finished(c))) continue;
            const abs = resolve(this.home, window.localPath || '');
            // Страховка: только внутри исходники/<login>/scout/
            if (!abs.startsWith(resolve(this.home, 'исходники') + sep) || !abs.includes(`${sep}scout${sep}`)) {
                this.logger.warn(`skip ${window.localPath}: not a scout window path`);
                continue;
            }
            freed += await this.remove(abs);
            for (const clip of window.clips) {
                freed += await this.remove(join(this.home, 'studio/.data/editor', `clip_${clip.id}`));
            }
            await window.update({ status: SourceStatusEnum.DISCARDED, meta: { ...window.meta, deletedAt: new Date() } });
            removed++;
        }
        if (removed) this.logger.log(`cleanup: ${removed} scout windows, ${(freed / 1e6).toFixed(0)} MB freed`);
        return { removed, freedMb: Math.round(freed / 1e6) };
    }

    private finished(clip: Clip) {
        const age = Date.now() - clip.updatedAt.getTime();
        if (clip.status === ClipStatusEnum.DISCARDED || clip.status === ClipStatusEnum.FAILED) return age > 2 * DAY;
        if (clip.status === ClipStatusEnum.POSTED || clip.status === ClipStatusEnum.MEASURED) return age > 7 * DAY;
        return false;
    }

    private async remove(path: string) {
        try {
            const info = await stat(path);
            const size = info.isDirectory() ? 0 : info.size;
            await rm(path, { recursive: true, force: true });
            return size;
        } catch {
            return 0;
        }
    }
}
