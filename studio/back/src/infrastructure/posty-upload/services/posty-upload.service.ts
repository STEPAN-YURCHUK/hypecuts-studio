import { Injectable, Logger } from '@nestjs/common';
import { basename } from 'path';
import { chromium } from 'playwright';

/**
 * Загрузка файла на upload-link Posty (страница posty.hu/feltoltes/<jwt>) — тот же путь,
 * что у человека: input[type=file] → страница сама грузит в R2 и пишет «uploaded».
 * Браузер headless и без профиля: ссылка работает без входа.
 */
@Injectable()
export class PostyUploadService {
    private readonly logger = new Logger(PostyUploadService.name);

    async upload(url: string, absFile: string, timeoutMs = 10 * 60 * 1000) {
        const name = basename(absFile);
        const browser = await chromium.launch();
        try {
            const page = await browser.newPage();
            await page.goto(url, { waitUntil: 'networkidle' });
            await page.setInputFiles('input[type=file]', absFile);

            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline) {
                await page.waitForTimeout(1000);
                // Баннер cookies в конце страницы — отрезаем, чтобы не путать слова
                const body = (await page.innerText('body')).split('You decide')[0];
                if (/expired|lejárt/i.test(body)) throw new Error('posty upload link expired');
                if (/failed|error|hiba/i.test(body)) throw new Error(`posty upload failed: ${body.slice(-300)}`);
                if (body.includes(name) && /uploaded/i.test(body) && !/uploading/i.test(body)) {
                    this.logger.log(`uploaded ${name}`);
                    return;
                }
            }
            throw new Error(`posty upload timeout for ${name}`);
        } finally {
            await browser.close();
        }
    }
}
