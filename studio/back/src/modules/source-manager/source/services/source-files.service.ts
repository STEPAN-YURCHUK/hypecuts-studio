import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readdir, stat } from 'fs/promises';
import { join, relative } from 'path';

const VIDEO_RE = /\.(mp4|ts|mov|mkv|webm)$/i;
const ROOT = 'исходники';

/** Видеофайлы в исходники/ — выбор исходника для кандидата в дашборде (пока нет Scout). */
@Injectable()
export class SourceFilesService {
    constructor(private readonly configService: ConfigService) {}

    async list() {
        const home = this.configService.get<string>('HYPECUTS_HOME');
        const files: { path: string; sizeMb: number; modifiedAt: Date }[] = [];
        const walk = async (dir: string) => {
            for (const entry of await readdir(dir, { withFileTypes: true })) {
                if (entry.name.startsWith('.')) continue;
                const full = join(dir, entry.name);
                if (entry.isDirectory()) await walk(full);
                else if (VIDEO_RE.test(entry.name)) {
                    const info = await stat(full);
                    files.push({ path: relative(home, full), sizeMb: Math.round(info.size / 1e5) / 10, modifiedAt: info.mtime });
                }
            }
        };
        await walk(join(home, ROOT));
        return files.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());
    }
}
