import { Injectable } from '@nestjs/common';
import { StatRepository } from '../repositories/stat.repository';
import { AnalyticsRow } from '../types/analytics-row.type';

const TZ = 'Europe/Kiev';
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const localHm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);

/** Сводки по постам: для страницы «Аналитика» и как датасет для Analyst-агента. */
@Injectable()
export class AnalyticsService {
    constructor(private readonly statRepository: StatRepository) {}

    async rows(days = 30): Promise<AnalyticsRow[]> {
        const rows = await this.statRepository.postsWithLatest(new Date(Date.now() - days * 86400_000));
        const v24 = await this.statRepository.views24h(rows.map((r) => r.postId));
        return rows.map((r) => {
            const known = r.raw ? r.raw.viewsKnown !== false : false;
            return {
                postId: r.postId,
                clipId: r.clipId,
                platform: r.platform,
                url: r.url,
                postedAt: r.postedAt,
                capturedAt: r.capturedAt,
                views: known ? r.views : null,
                views24h: known ? (v24.get(r.postId) ?? null) : null,
                likes: r.likes,
                comments: r.comments,
                shares: r.shares,
                earningsCents: r.earningsCents || 0,
                earningsEstimated: Boolean(r.raw?.cr && !r.raw.cr.paidCents && r.raw.cr.estimatedCents),
                streamer: r.streamer,
                campaignKey: r.campaignKey,
                hook1: r.hook1,
                hook2: r.hook2,
                lengthSec: r.lengthSec,
                imported: r.imported,
            };
        });
    }

    async overview(days = 30) {
        const rows = await this.rows(days);
        const sum = (xs: AnalyticsRow[], f: (r: AnalyticsRow) => number | null) => xs.reduce((n, r) => n + (f(r) ?? 0), 0);

        const byPlatform = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'].map((platform) => {
            const xs = rows.filter((r) => r.platform === platform);
            const measured = xs.filter((r) => r.views != null);
            return {
                platform,
                posts: xs.length,
                measured: measured.length,
                views: sum(measured, (r) => r.views),
                avgViews: measured.length ? Math.round(sum(measured, (r) => r.views) / measured.length) : null,
                likes: sum(xs, (r) => r.likes),
            };
        });

        const groupKey = (r: AnalyticsRow) => r.campaignKey || r.streamer || 'other';
        const groups = new Map<string, AnalyticsRow[]>();
        for (const r of rows) groups.set(groupKey(r), [...(groups.get(groupKey(r)) || []), r]);
        const bySource = [...groups.entries()].map(([key, xs]) => {
            const measured = xs.filter((r) => r.views != null);
            return {
                key,
                kind: xs[0].campaignKey ? 'campaign' : 'streamer',
                clips: new Set(xs.map((r) => r.clipId)).size,
                posts: xs.length,
                views: sum(measured, (r) => r.views),
                avgViews: measured.length ? Math.round(sum(measured, (r) => r.views) / measured.length) : null,
                earningsCents: sum(xs, (r) => r.earningsCents),
            };
        });

        // Просмотры по дню выхода (последний снимок), по площадкам
        const daily = new Map<string, Record<string, number>>();
        for (const r of rows) {
            if (r.views == null) continue;
            const key = dayKey(new Date(r.postedAt));
            const day = daily.get(key) || { TIKTOK: 0, INSTAGRAM: 0, YOUTUBE: 0 };
            day[r.platform] = (day[r.platform] || 0) + r.views;
            daily.set(key, day);
        }

        return {
            days,
            totals: {
                posts: rows.length,
                clips: new Set(rows.map((r) => r.clipId)).size,
                views: sum(rows, (r) => r.views),
                likes: sum(rows, (r) => r.likes),
                earningsCents: sum(rows, (r) => r.earningsCents),
                lastCapturedAt: rows.reduce<Date | null>((m, r) => (r.capturedAt && (!m || r.capturedAt > m) ? r.capturedAt : m), null),
            },
            byPlatform,
            bySource,
            daily: [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
        };
    }

    /** Компактная таблица для Analyst: одна строка на клип, площадки в колонках. */
    async datasetForAgent(days = 30) {
        const rows = await this.rows(days);
        const clips = new Map<number, AnalyticsRow[]>();
        for (const r of rows) clips.set(r.clipId, [...(clips.get(r.clipId) || []), r]);
        const lines = [...clips.values()].map((xs) => {
            const r = xs[0];
            const posted = new Date(r.postedAt);
            const age = Math.round((Date.now() - posted.getTime()) / 3600_000);
            const plat = xs
                .map((x) => `${x.platform.slice(0, 2)}=${x.views ?? '?'}v/${x.likes ?? 0}l${x.views24h != null ? `(24h:${x.views24h})` : ''}`)
                .join(' ');
            const money = xs.reduce((n, x) => n + x.earningsCents, 0);
            return `#${r.clipId} | ${r.campaignKey || r.streamer || '?'} | ${dayKey(posted)} ${localHm(posted)} ${posted.toLocaleDateString('en-US', { weekday: 'short', timeZone: TZ })} | age ${age}h | ${r.lengthSec ? `${Math.round(r.lengthSec)}s` : 'len?'} | "${r.hook1 || ''}${r.hook2 ? ' / ' + r.hook2 : ''}" | ${plat}${money ? ` | $${(money / 100).toFixed(2)}` : ''}`;
        });
        return { count: clips.size, text: lines.join('\n') };
    }
}
