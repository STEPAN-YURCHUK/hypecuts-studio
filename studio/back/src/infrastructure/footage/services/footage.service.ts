import { Injectable, Logger } from '@nestjs/common';
import { createWriteStream, existsSync } from 'fs';
import { mkdir, readdir, rename, rm, stat } from 'fs/promises';
import { basename, join } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { chromium } from 'playwright';

type Asset = { name: string; url: string; sizeMb: number };

/** Больше не качаем: диск и время рендера. 4K-оригинал трейлера ~1 ГБ — берём, если влезает. */
const MAX_TOTAL_MB = 3000;
const MAX_FILES = 6;
const MAX_SOURCE_MB = 1300;

/**
 * Официальный футаж кампаний по ссылкам из брифа:
 * - MediaSilo (app.mediasilo.com/review/…) — открываем страницу как человек, проходим по папкам,
 *   берём ссылки на файлы, которые страница сама отдаёт (скачивание у ссылки разрешено);
 * - прямые ссылки на .mp4/.mov.
 * Google Drive / Dropbox / прочее — пока вручную (вернём в problems).
 */
@Injectable()
export class FootageService {
    private readonly logger = new Logger(FootageService.name);

    async download(links: string[], absDir: string): Promise<{ files: string[]; problems: string[] }> {
        await mkdir(absDir, { recursive: true });
        // Человек уже положил футаж в папку (после «скачай вручную») — берём его
        const existing = (await readdir(absDir)).filter((f) => /\.(mp4|mov|m4v)$/i.test(f)).map((f) => join(absDir, f));
        if (existing.length) return { files: existing, problems: [] };
        const assets: Asset[] = [];
        const problems: string[] = [];
        for (const link of [...new Set(links)]) {
            try {
                if (/app\.mediasilo\.com\/review\//.test(link)) assets.push(...(await this.mediasilo(link)));
                else if (/\.(mp4|mov|m4v)(\?|$)/i.test(link)) assets.push({ name: basename(new URL(link).pathname), url: link, sizeMb: 0 });
                else if (/drive\.google|dropbox|mega\.nz|wetransfer|frame\.io/i.test(link)) problems.push(`скачай вручную: ${link}`);
            } catch (error) {
                problems.push(`${link}: ${String(error.message).split('\n')[0]}`);
            }
        }

        const files: string[] = [];
        let total = 0;
        // Spotlight-страницы MediaSilo — скачиваем кнопкой у каждого видео (как человек)
        for (const link of [...new Set(links)].filter((l) => /app\.mediasilo\.com\/spotlight\//.test(l))) {
            try {
                for (const f of await this.spotlight(link, absDir)) {
                    files.push(f);
                    total += (await stat(f)).size / 1e6;
                }
            } catch (error) {
                problems.push(`страница не отдала файл автоматически — открой ${link} и скачай видео`);
                this.logger.warn(`spotlight ${link}: ${error.message}`);
            }
        }
        for (const asset of assets.slice(0, MAX_FILES)) {
            if (total + asset.sizeMb > MAX_TOTAL_MB) {
                problems.push(`пропущен (лимит ${MAX_TOTAL_MB} МБ): ${asset.name}`);
                continue;
            }
            const out = join(absDir, asset.name.replace(/[^\w.\- ]+/g, '_'));
            try {
                if (!existsSync(out)) await this.fetchTo(asset.url, out);
                total += (await stat(out)).size / 1e6;
                files.push(out);
            } catch (error) {
                problems.push(`${asset.name}: ${error.message}`);
            }
        }
        return { files, problems };
    }

    /** MediaSilo spotlight: видео в сетке, у каждого — иконка скачивания. Качаем до MAX_FILES видео. */
    private async spotlight(link: string, absDir: string): Promise<string[]> {
        const browser = await this.launchVisible();
        try {
            const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1360, height: 900 } });
            await page.goto(link, { waitUntil: 'load', timeout: 90_000 });
            await page.waitForTimeout(5000);
            const items = page.locator('[class*="theme2-module__item"]');
            const files: string[] = [];
            for (let i = 0; i < (await items.count()) && files.length < MAX_FILES; i++) {
                const item = items.nth(i);
                const name = (await item.locator('[class*="filename"]').first().innerText().catch(() => '')).trim();
                if (!/\.(mp4|mov|m4v)$/i.test(name)) continue;
                const out = join(absDir, name.replace(/[^\w.\- ]+/g, '_'));
                if (existsSync(out)) {
                    files.push(out);
                    continue;
                }
                await item.hover();
                const [download] = await Promise.all([
                    // Если загрузка не началась за 90 с — страница не отдаёт файл фоновому браузеру, качать вручную
                    page.waitForEvent('download', { timeout: 90_000 }),
                    item.locator('[class*="allowdownload"] svg').first().click(),
                ]);
                await download.saveAs(out);
                this.logger.log(`footage ${name} downloaded (spotlight)`);
                files.push(out);
            }
            if (!files.length) throw new Error('на странице MediaSilo нет видео для скачивания');
            return files;
        } finally {
            await browser.close();
        }
    }

    /** Видео ссылки MediaSilo со всех папок: оригинал, если не слишком большой, иначе облегчённая копия. */
    private async mediasilo(link: string): Promise<Asset[]> {
        const browser = await this.launchVisible();
        try {
            const page = await browser.newPage();
            const lists: any[][] = [];
            const folders: string[] = [];
            page.on('response', async (r) => {
                const u = r.url();
                if (!u.includes('api.mediasilo.com/v3/quicklinks') || r.status() !== 200) return;
                const body = await r.json().catch(() => null);
                if (!Array.isArray(body)) return;
                if (/\/assets\?/.test(u)) lists.push(body);
                if (/\/(folders|subfolders)\?/.test(u)) folders.push(...body.map((f) => f.name || f.title).filter(Boolean));
            });
            await page.goto(link, { waitUntil: 'load', timeout: 90_000 });
            await page.waitForTimeout(5000);
            // Папки открываем кликом — как человек (страница сама подгрузит их файлы)
            for (const name of [...new Set(folders)].slice(0, 6)) {
                await page.getByText(name, { exact: true }).first().click().catch(() => undefined);
                await page.waitForTimeout(3500);
                await page.goBack().catch(() => undefined);
                await page.waitForTimeout(1500);
            }
            const assets: Asset[] = [];
            for (const a of lists.flat()) {
                if (a.type !== 'video') continue;
                const der = (t: string) => (a.derivatives || []).find((d) => d.type === t && d.url);
                const source = der('source');
                const sizeMb = (source?.fileSize || a.fileSize || 0) / 1024;
                const pick = source && sizeMb <= MAX_SOURCE_MB ? source : der('hq') || der('proxy') || source;
                if (pick && !assets.some((x) => x.name === a.fileName)) {
                    assets.push({ name: a.fileName || `${a.id}.mp4`, url: pick.url, sizeMb: pick === source ? sizeMb : (pick.fileSize || 0) / 1024 });
                }
            }
            if (!assets.length) throw new Error('на странице MediaSilo нет видео (или ссылка устарела)');
            return assets;
        } finally {
            await browser.close();
        }
    }

    /**
     * Обычное окно Chrome за пределами экрана: MediaSilo не отдаёт список файлов фоновому (headless)
     * браузеру. Притворяться обычным браузером не будем — просто открываем настоящий.
     */
    private launchVisible() {
        return chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=-2400,0', '--window-size=1280,800'] });
    }

    private async fetchTo(url: string, out: string) {
        const tmp = `${out}.part`;
        await rm(tmp, { force: true });
        const res = await fetch(url);
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        await pipeline(Readable.fromWeb(res.body as any), createWriteStream(tmp));
        await rename(tmp, out);
        this.logger.log(`footage ${basename(out)} downloaded`);
    }
}
