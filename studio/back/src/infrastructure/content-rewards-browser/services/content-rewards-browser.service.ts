import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir } from 'fs/promises';
import { join } from 'path';
import { BrowserContext, chromium, Page } from 'playwright';
import { CrCampaign } from '../types/cr-campaign.type';
import { CrSubmitResult } from '../types/cr-submit-result.type';
import { CrSubmission } from '../types/cr-submission.type';

/** Признаки, что сессия Content Rewards протухла: на странице кампании снова «Sign in». */
const SIGNED_OUT_RE = /\bSign in\b|Create Account/;

/**
 * Сабмит ссылки на пост в кампанию Content Rewards через UI — тот же диалог «Submit clip»,
 * что у человека. Профиль Chrome (studio/.browser-profile) залогинен один раз руками:
 * `npm run browser:login`.
 *
 * Профиль нельзя открыть двумя браузерами сразу, а в очереди mech два слота —
 * поэтому все операции идут через внутреннюю очередь (мьютекс).
 */
@Injectable()
export class ContentRewardsBrowserService {
    private readonly logger = new Logger(ContentRewardsBrowserService.name);
    private readonly profileDir: string;
    private readonly shotsDir: string;
    private lock: Promise<unknown> = Promise.resolve();

    constructor(private readonly configService: ConfigService) {
        const studio = join(configService.get<string>('HYPECUTS_HOME'), 'studio');
        this.profileDir = join(studio, '.browser-profile');
        this.shotsDir = join(studio, '.data', 'cr-shots');
    }

    /** Ссылка на пост → сабмит. Бросает ошибку с текстом причины из диалога CR. */
    async submit(campaignId: string, postUrl: string): Promise<CrSubmitResult> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            const page = context.pages()[0] || (await context.newPage());
            const shot = join(this.shotsDir, `${Date.now()}-${campaignId.slice(0, 8)}.png`);
            try {
                await this.openCampaign(page, campaignId);
                await page.getByRole('button', { name: /submit clip/i }).first().click();
                const dialog = page.locator('[role=dialog]').last();
                await dialog.getByLabel('Clip link').fill(postUrl);

                // CR сам проверяет: свой аккаунт, ещё не сабмичен, вышел ≤30 мин назад
                await page.waitForTimeout(4000);
                const problem = await this.findProblem(dialog);
                if (problem) {
                    await page.screenshot({ path: shot }).catch(() => undefined);
                    throw new Error(`content rewards rejected link: ${problem}`);
                }

                // Чекбокс скрыт (sr-only) — кликаем по подписи
                await dialog.getByText(/I've read the requirements/i).click();
                const submit = dialog.getByRole('button', { name: /^submit clip$/i });
                await submit.waitFor({ state: 'visible' });
                for (let i = 0; i < 20 && !(await submit.isEnabled()); i++) await page.waitForTimeout(500);
                if (!(await submit.isEnabled())) {
                    await page.screenshot({ path: shot }).catch(() => undefined);
                    throw new Error(`submit button stayed disabled: ${(await dialog.innerText()).replace(/\n+/g, ' | ').slice(0, 400)}`);
                }

                await submit.click();
                // Успех = диалог закрылся без текста ошибки
                await dialog.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => undefined);
                await page.waitForTimeout(1500);
                await page.screenshot({ path: shot }).catch(() => undefined);
                if (await dialog.isVisible()) {
                    throw new Error(`dialog did not close after submit: ${(await dialog.innerText()).replace(/\n+/g, ' | ').slice(0, 400)}`);
                }
                const message = (await page.locator('[data-sonner-toast], [role=status]').allInnerTexts().catch(() => [])).join(' | ');
                this.logger.log(`submitted ${postUrl} → ${campaignId}`);
                return { screenshot: shot, message };
            } finally {
                await context.close();
            }
        });
    }

    /**
     * Все наши сабмиты со статистикой поста — тот же JSON API, что дёргает страница «Submissions»
     * (под сессией профиля). Только чтение. Просмотры Instagram есть только здесь.
     */
    async fetchSubmissions(): Promise<CrSubmission[]> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                const page = context.pages()[0] || (await context.newPage());
                await page.goto('https://contentrewards.com/c/submissions', { waitUntil: 'domcontentloaded', timeout: 60_000 });
                if (SIGNED_OUT_RE.test(await page.innerText('body'))) {
                    throw new Error('content rewards session expired — run `npm run browser:login`');
                }
                const rows: any[] = [];
                let cursor: string | null = null;
                for (let i = 0; i < 20; i++) {
                    const params = new URLSearchParams({ limit: '50', creatorView: 'true', retainer: 'false', ...(cursor ? { cursor } : {}) });
                    const res = await page.request.get(`https://contentrewards.com/api/submission/submissions?${params}`);
                    const body = await res.json();
                    if (!body.success) throw new Error(`cr submissions: ${res.status()}`);
                    rows.push(...body.data);
                    cursor = body.pagination?.nextCursor || null;
                    if (!cursor) break;
                }

                const paid = new Map<string, number>();
                for (let i = 0; i < rows.length; i += 50) {
                    const ids = rows.slice(i, i + 50).map((r) => r.id).join(',');
                    const res = await page.request.get(`https://contentrewards.com/api/submission/payouts?limit=100&submissionIds=${encodeURIComponent(ids)}`);
                    const body = await res.json().catch(() => ({ data: [] }));
                    for (const payout of body.data || []) {
                        const id = payout.submissionId;
                        const cents = Number(payout.amountCents ?? payout.netCents ?? payout.grossCents ?? 0);
                        if (id) paid.set(id, (paid.get(id) || 0) + cents);
                    }
                }

                return rows.map((r) => ({
                    id: r.id,
                    campaignId: r.campaignId,
                    campaignName: r.campaignName,
                    status: r.status,
                    reviewStatus: r.reviewStatus,
                    platform: r.socialMediaPost?.platform,
                    postUrl: r.socialMediaPost?.postUrl,
                    views: Number(r.socialMediaPost?.views || 0),
                    likes: Number(r.socialMediaPost?.likes || 0),
                    comments: Number(r.socialMediaPost?.comments || 0),
                    shares: Number(r.socialMediaPost?.shares || 0),
                    rateCents: Number(r.cpmTerms?.rateCents || 0),
                    minPayoutCents: Number(r.cpmTerms?.minPayoutCents || 0),
                    paidCents: paid.get(r.id) || 0,
                }));
            } finally {
                await context.close();
            }
        });
    }

    /**
     * Метрики Reels под залогиненным Instagram (тот же профиль Chrome — поэтому здесь, под общим мьютексом).
     * Внутренний API сайта: /api/v1/media/<id>/info/ → play_count. Только чтение.
     * Возвращает shortcode → метрики; пустая карта, если Instagram не залогинен.
     */
    async instagramMetrics(shortcodes: string[]): Promise<Map<string, { views: number | null; likes: number | null; comments: number | null }>> {
        const result = new Map<string, { views: number | null; likes: number | null; comments: number | null }>();
        if (!shortcodes.length) return result;
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                const page = context.pages()[0] || (await context.newPage());
                await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
                const cookies = await context.cookies('https://www.instagram.com');
                if (!cookies.some((c) => c.name === 'sessionid')) {
                    throw new Error('instagram not logged in — run `npm run browser:login -- instagram`');
                }
                for (const code of shortcodes) {
                    // Один обрыв сети (ECONNRESET) не должен ронять весь заход — повторяем этот пост, потом идём дальше
                    let item: Record<string, unknown> | undefined;
                    for (let attempt = 1; attempt <= 3; attempt++) {
                        try {
                            const res = await page.request.get(`https://www.instagram.com/api/v1/media/${this.igMediaId(code)}/info/`, {
                                headers: { 'x-ig-app-id': '936619743392459', 'x-requested-with': 'XMLHttpRequest' },
                                timeout: 30_000,
                            });
                            if (!res.ok()) {
                                this.logger.warn(`instagram ${code}: HTTP ${res.status()} (попытка ${attempt})`);
                                if (res.status() < 500 && res.status() !== 429) break;
                            } else {
                                item = (await res.json()).items?.[0];
                                break;
                            }
                        } catch (error) {
                            this.logger.warn(`instagram ${code}: ${error.message.split('\n')[0]} (попытка ${attempt})`);
                        }
                        await page.waitForTimeout(2000 * attempt);
                    }
                    if (!item) continue;
                    const num = (v: unknown) => (typeof v === 'number' ? v : null);
                    result.set(code, {
                        views: num(item.play_count) ?? num(item.ig_play_count) ?? num(item.view_count),
                        likes: num(item.like_count),
                        comments: num(item.comment_count),
                    });
                    await page.waitForTimeout(400);
                }
                return result;
            } finally {
                await context.close();
            }
        });
    }

    /** Shortcode Reels → числовой media id (base64-алфавит Instagram). */
    private igMediaId(shortcode: string) {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        let id = BigInt(0);
        for (const ch of shortcode.slice(0, 11)) id = id * BigInt(64) + BigInt(alphabet.indexOf(ch));
        return id.toString();
    }

    /** Залогинен ли Instagram в профиле Studio (cookie sessionid). */
    async instagramLoggedIn(): Promise<boolean> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                return (await context.cookies('https://www.instagram.com')).some((c) => c.name === 'sessionid');
            } finally {
                await context.close();
            }
        });
    }

    /** Жива ли сессия (для утренней проверки и диагностики). */
    async isSignedIn(campaignId: string): Promise<boolean> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                const page = context.pages()[0] || (await context.newPage());
                await page.goto(`https://contentrewards.com/c/campaigns/${campaignId}`, { waitUntil: 'networkidle' });
                return !SIGNED_OUT_RE.test(await page.innerText('body'));
            } finally {
                await context.close();
            }
        });
    }

    /**
     * Открытые кампании из Discover (тот же JSON, что грузит страница Discover) + детали каждой
     * (правила подписи, требования, материалы). Только чтение.
     */
    async discoverCampaigns(limit = 400): Promise<CrCampaign[]> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                const page = context.pages()[0] || (await context.newPage());
                await page.goto('https://contentrewards.com/c/discover', { waitUntil: 'domcontentloaded', timeout: 60_000 });
                if (SIGNED_OUT_RE.test(await page.innerText('body'))) {
                    throw new Error('content rewards session expired — run `npm run browser:login`');
                }
                const summaries: any[] = [];
                let cursor: string | null = null;
                while (summaries.length < limit) {
                    const params = new URLSearchParams({ collapseGroups: 'true', limit: '50', view: 'summary', ...(cursor ? { cursor } : {}) });
                    const body = await (await page.request.get(`https://contentrewards.com/api/campaign/campaigns/discover?${params}`)).json();
                    if (!body.success) throw new Error('cr discover failed');
                    summaries.push(...body.data);
                    cursor = body.pagination?.nextCursor || null;
                    if (!cursor || !body.data.length) break;
                }
                return summaries.map((c) => this.toCampaign(c, null));
            } finally {
                await context.close();
            }
        });
    }

    /** Детали кампании: правила, требования, материалы. */
    async campaignDetails(ids: string[]): Promise<Map<string, any>> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            const result = new Map<string, any>();
            try {
                const page = context.pages()[0] || (await context.newPage());
                await page.goto('https://contentrewards.com/c/discover', { waitUntil: 'domcontentloaded', timeout: 60_000 });
                for (const id of ids) {
                    const body = await (await page.request.get(`https://contentrewards.com/api/campaign/campaigns/${id}`)).json().catch(() => null);
                    if (body?.data) result.set(id, body.data);
                    await page.waitForTimeout(300);
                }
                return result;
            } finally {
                await context.close();
            }
        });
    }

    toCampaign(summary: any, detail: any | null): CrCampaign {
        const cfg = detail?.configuration || {};
        return {
            id: summary.id,
            name: summary.name,
            organization: summary.organizationName || detail?.organization?.name || null,
            description: (detail?.description || summary.description || '').trim(),
            categories: (summary.categories || []).map((c) => c.id),
            platforms: summary.platforms || [],
            payouts: (summary.payouts?.length
                ? summary.payouts.filter((p) => (p.payoutType || summary.payoutType || 'cpm') === 'cpm' && p.rateCents)
                : // В деталях ставки лежат иначе: configuration.payoutModel { platform, rate, minPayout, maxPayout }
                  (cfg.payoutModel || []).map((p) => ({ platform: p.platform, rateCents: p.rate, minPayoutCents: p.minPayout, maxPayoutCents: p.maxPayout }))
            ).map((p) => ({ platform: p.platform, rateCents: p.rateCents, minPayoutCents: p.minPayoutCents || 0, maxPayoutCents: p.maxPayoutCents || 0 })),
            budgetCents: summary.budgetCents || cfg.budget || 0,
            spentPercent: (summary.metrics?.budgetProgressBps || 0) / 100,
            creators: summary.metrics?.creatorCount || 0,
            requiresApplication: Boolean(summary.requiresApplication),
            status: summary.status,
            createdAt: summary.createdAt,
            guidelines: cfg.content?.guidelines || null,
            rules: cfg.rules || null,
            requirement: cfg.requirement || null,
            references: (cfg.referenceMaterial || summary.referenceMaterials || []).map((r) => ({ name: r.name || null, url: r.url, mediaType: r.mediaType })),
        };
    }

    /**
     * Вступить в кампанию: кнопка «Join Campaign» и подтверждение, если оно есть.
     * Успех — на странице появилась «Submit clip». Скриншот — в .data/cr-shots.
     */
    async joinCampaign(campaignId: string): Promise<{ joined: boolean; already: boolean; screenshot: string; text: string }> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            const page = context.pages()[0] || (await context.newPage());
            const shot = join(this.shotsDir, `${Date.now()}-join-${campaignId.slice(0, 8)}.png`);
            const submitVisible = async () => (await page.getByRole('button', { name: /submit clip/i }).count()) > 0;
            try {
                await this.openCampaign(page, campaignId);
                if (await submitVisible()) return { joined: true, already: true, screenshot: '', text: '' };
                await page.getByRole('button', { name: /join campaign/i }).first().click();
                await page.waitForTimeout(2500);
                // Возможный диалог: галочки согласия и кнопка подтверждения
                const dialog = page.locator('[role=dialog]').last();
                if (await dialog.isVisible().catch(() => false)) {
                    for (const box of await dialog.getByRole('checkbox').all()) {
                        if (!(await box.isChecked().catch(() => true))) await box.check({ force: true }).catch(() => undefined);
                    }
                    const confirm = dialog.getByRole('button', { name: /join|confirm|continue|accept|agree/i }).last();
                    if (await confirm.count()) await confirm.click();
                    await page.waitForTimeout(3000);
                }
                await page.reload({ waitUntil: 'networkidle' }).catch(() => undefined);
                const joined = await submitVisible();
                await page.screenshot({ path: shot }).catch(() => undefined);
                const text = (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
                this.logger.log(`join ${campaignId}: ${joined ? 'ok' : 'not confirmed'}`);
                return { joined, already: false, screenshot: shot, text };
            } finally {
                await context.close();
            }
        });
    }

    /** Кампании, в которые аккаунт уже вступил (страница «Campaigns»): id из ссылок. */
    async joinedCampaignIds(): Promise<string[]> {
        return await this.exclusive(async () => {
            const context = await this.launch();
            try {
                const page = context.pages()[0] || (await context.newPage());
                // Страница сама запрашивает статистику по своим кампаниям: ...?campaignIds=a,b,c — берём id оттуда
                const ids = new Set<string>();
                page.on('request', (r) => {
                    const list = new URL(r.url()).searchParams.get('campaignIds');
                    if (list) for (const id of list.split(',')) if (/^[0-9a-f-]{36}$/.test(id)) ids.add(id);
                });
                await page.goto('https://contentrewards.com/c/campaigns', { waitUntil: 'networkidle', timeout: 60_000 });
                await page.waitForTimeout(1500);
                return [...ids];
            } finally {
                await context.close();
            }
        });
    }

    private async openCampaign(page: Page, campaignId: string) {
        await page.goto(`https://contentrewards.com/c/campaigns/${campaignId}`, { waitUntil: 'networkidle', timeout: 60_000 });
        const body = await page.innerText('body');
        if (SIGNED_OUT_RE.test(body)) {
            throw new Error('content rewards session expired — run `npm run browser:login`');
        }
    }

    /** Строка-причина из диалога: «Posted 23 h ago…», «already submitted», «not from your linked accounts». */
    private async findProblem(dialog: ReturnType<Page['locator']>) {
        const text = await dialog.innerText();
        const line = text
            .split('\n')
            .map((l) => l.trim())
            .find((l) => /ago\.|can't be submitted for|already submitted|not .*linked|invalid|not supported|couldn't|could not/i.test(l) && !/posts can't be submitted$/i.test(l));
        return line || null;
    }

    private async launch(): Promise<BrowserContext> {
        await mkdir(this.shotsDir, { recursive: true });
        return await chromium.launchPersistentContext(this.profileDir, {
            channel: 'chrome',
            headless: true,
            viewport: { width: 1360, height: 900 },
            ignoreDefaultArgs: ['--enable-automation'],
            args: ['--disable-blink-features=AutomationControlled'],
        });
    }

    private exclusive<T>(fn: () => Promise<T>): Promise<T> {
        const run = this.lock.then(fn, fn);
        this.lock = run.catch(() => undefined);
        return run;
    }
}
