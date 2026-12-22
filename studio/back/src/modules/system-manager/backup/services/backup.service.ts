import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { spawn } from 'child_process';
import { createWriteStream } from 'fs';
import { mkdir, readdir, rename, rm, stat } from 'fs/promises';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import { createGzip } from 'zlib';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

/** Сколько ежедневных копий хранить. */
const KEEP = 14;

/**
 * Ночной бэкап базы: pg_dump из контейнера Postgres → studio/.data/backups/hypecuts-YYYY-MM-DD.sql.gz.
 * Пишем во временный файл и переименовываем только после успеха — битый дамп не затрёт хороший.
 * Восстановление: см. studio/README.md.
 */
@Injectable()
export class BackupService {
    private readonly logger = new Logger(BackupService.name);
    private readonly studio: string;

    constructor(
        private readonly configService: ConfigService,
        private readonly telegramService: TelegramService,
    ) {
        this.studio = join(configService.get<string>('HYPECUTS_HOME'), 'studio');
    }

    @Cron('30 3 * * *', { name: CRON_TASK.BACKUP, timeZone: 'Europe/Kiev' })
    async onSchedule() {
        try {
            await this.run();
        } catch (error) {
            this.logger.error(`backup failed: ${error.message}`);
            await this.telegramService.notify(`🔴 <b>Бэкап базы не удался</b>\n<code>${String(error.message).slice(0, 400)}</code>`);
        }
    }

    async run() {
        const dir = join(this.studio, '.data/backups');
        await mkdir(dir, { recursive: true });
        // Дата по Киеву: бэкап в 03:30 по Киеву — это «сегодня» по Киеву, а не вчера по UTC
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kiev', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        const name = `hypecuts-${day}.sql.gz`;
        const tmp = join(dir, `${name}.part`);

        const child = spawn(
            'docker',
            ['compose', '-f', join(this.studio, 'docker-compose.yml'), 'exec', '-T', 'postgres', 'pg_dump', '-U', 'hypecuts', '--clean', '--if-exists', 'hypecuts'],
            { stdio: ['ignore', 'pipe', 'pipe'] },
        );
        let stderr = '';
        child.stderr.on('data', (c) => (stderr += c));
        const exit = new Promise<number>((resolve, reject) => {
            child.on('error', reject);
            child.on('close', resolve);
        });
        await pipeline(child.stdout, createGzip(), createWriteStream(tmp));
        const code = await exit;
        if (code !== 0) {
            await rm(tmp, { force: true });
            throw new Error(`pg_dump exited ${code}: ${stderr.slice(-300)}`);
        }
        const size = (await stat(tmp)).size;
        if (size < 1000) {
            await rm(tmp, { force: true });
            throw new Error(`dump is suspiciously small (${size} bytes)`);
        }
        await rename(tmp, join(dir, name));

        // Ротация: старше KEEP последних — удаляем
        const files = (await readdir(dir)).filter((f) => /^hypecuts-\d{4}-\d{2}-\d{2}\.sql\.gz$/.test(f)).sort();
        for (const old of files.slice(0, Math.max(0, files.length - KEEP))) await rm(join(dir, old), { force: true });

        this.logger.log(`backup ${name}: ${(size / 1024).toFixed(0)} KB`);
        return { file: name, sizeKb: Math.round(size / 1024), kept: Math.min(files.length, KEEP) };
    }
}
