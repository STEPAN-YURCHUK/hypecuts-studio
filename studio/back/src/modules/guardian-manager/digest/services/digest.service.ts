import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunRepository } from 'src/modules/agent-manager/agent-run/repositories/agent-run.repository';
import { AnalyticsService } from 'src/modules/analytics-manager/stat/services/analytics.service';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { PostRepository } from 'src/modules/publishing-manager/post/repositories/post.repository';
import { addDays, zonedDate, zonedToUtc } from 'src/modules/publishing-manager/post/utils/zoned-time.util';
import { IncidentRepository } from '../../incident/repositories/incident.repository';
import { IncidentStatusEnum } from '../../incident/enums/incident-status.enum';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

const TZ = 'Europe/Kiev';
const PLATFORM_SHORT: Record<string, string> = { TIKTOK: 'TT', INSTAGRAM: 'IG', YOUTUBE: 'YT' };
const hm = (d: Date) => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
const num = (n: number) => new Intl.NumberFormat('ru-RU').format(n);

/** Утренняя сводка в Telegram (09:00 Киев): вчера, сегодня, запас, лимиты, что ждёт человека. */
@Injectable()
export class DigestService {
    private readonly logger = new Logger(DigestService.name);

    constructor(
        private readonly telegramService: TelegramService,
        private readonly postRepository: PostRepository,
        private readonly analyticsService: AnalyticsService,
        private readonly clipService: ClipService,
        private readonly agentRunRepository: AgentRunRepository,
        private readonly incidentRepository: IncidentRepository,
    ) {}

    @Cron('0 9 * * *', { name: CRON_TASK.DIGEST, timeZone: TZ })
    async onSchedule() {
        try {
            await this.send();
        } catch (error) {
            this.logger.error(`digest failed: ${error.stack || error.message}`);
        }
    }

    async send() {
        const html = await this.build();
        await this.telegramService.notify(html, { silent: true });
        return { sent: true, html };
    }

    async build() {
        const today = zonedDate(new Date(), TZ);
        const todayStart = zonedToUtc(today, '00:00', TZ);
        const yesterdayStart = zonedToUtc(addDays(today, -1), '00:00', TZ);
        const tomorrowStart = zonedToUtc(addDays(today, 1), '00:00', TZ);

        // --- вчера
        const posted = await this.postRepository.findPostedBetween(yesterdayStart, todayStart);
        const clipsYesterday = new Set(posted.map((p) => p.clipId)).size;
        const byPlatform = posted.reduce<Record<string, number>>((acc, p) => ((acc[p.platform] = (acc[p.platform] || 0) + 1), acc), {});
        const cr = posted.filter((p) => p.crCampaignId);
        const crOk = cr.filter((p) => p.crSubmitStatus === 'SUBMITTED').length;
        const crBad = cr.filter((p) => ['MISSED', 'FAILED'].includes(p.crSubmitStatus)).length;

        // --- просмотры за 7 дней + лучший пост вчерашнего дня
        const rows = await this.analyticsService.rows(7);
        const views7 = rows.reduce((n, r) => n + (r.views ?? 0), 0);
        const viewsBy = rows.reduce<Record<string, number>>((acc, r) => ((acc[r.platform] = (acc[r.platform] || 0) + (r.views ?? 0)), acc), {});
        const earnings = rows.reduce((n, r) => n + r.earningsCents, 0);
        const best = rows
            .filter((r) => new Date(r.postedAt) >= yesterdayStart && new Date(r.postedAt) < todayStart && r.views != null)
            .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];

        // --- сегодня
        const todayPosts = (await this.postRepository.findAll({ from: new Date(), to: tomorrowStart })).filter(
            (p) => p.status !== 'CANCELLED' && p.scheduledAt < tomorrowStart,
        );
        const slots = new Map<string, { at: Date; hook: string; platforms: string[]; campaign: boolean }>();
        for (const p of todayPosts) {
            const key = `${p.scheduledAt.getTime()}|${p.clipId}`;
            const slot = slots.get(key) || { at: p.scheduledAt, hook: p.clip?.hook1 || `#${p.clipId}`, platforms: [], campaign: Boolean(p.crCampaignId) };
            slot.platforms.push(PLATFORM_SHORT[p.platform] || p.platform);
            slots.set(key, slot);
        }

        // --- запас, модерация, лимиты, инциденты
        const stock = await this.clipService.stockCount();
        const review = (await this.clipService.findAll({ statuses: [ClipStatusEnum.IN_REVIEW], limit: 1, offset: 0 })).total;
        const rate = (await this.agentRunRepository.latestRateLimit())?.rateLimit;
        const escalated = await this.incidentRepository.findByStatuses([IncidentStatusEnum.ESCALATED]);

        const lines = [
            `☀️ <b>HypeCuts — утро ${today.slice(8, 10)}.${today.slice(5, 7)}</b>`,
            '',
            `<b>Вчера:</b> ${clipsYesterday ? `${clipsYesterday} клип(ов), ${Object.entries(byPlatform).map(([k, v]) => `${PLATFORM_SHORT[k]} ${v}`).join(' · ')}` : 'ничего не вышло'}`,
            cr.length ? `Сабмиты CR: ✅ ${crOk}${crBad ? ` · ❌ ${crBad}` : ''}${cr.length - crOk - crBad ? ` · ⏳ ${cr.length - crOk - crBad}` : ''}` : '',
            best ? `Лучший: «${escapeHtml(best.hook1 || '')}» — ${num(best.views)} просм. (${PLATFORM_SHORT[best.platform]})` : '',
            '',
            `<b>7 дней:</b> ${num(views7)} просм. (${Object.entries(viewsBy).map(([k, v]) => `${PLATFORM_SHORT[k]} ${num(v)}`).join(' · ')})${earnings ? ` · ≈ $${(earnings / 100).toFixed(2)}` : ''}`,
            '',
            `<b>Сегодня:</b> ${slots.size ? '' : 'ничего не запланировано ⚠️'}`,
            ...[...slots.values()].sort((a, b) => a.at.getTime() - b.at.getTime()).map((s) => `• ${hm(s.at)} ${s.campaign ? '💰 ' : ''}${escapeHtml(s.hook.slice(0, 40))} (${s.platforms.join('+')})`),
            '',
            `<b>Запас:</b> ${stock} клипов в работе/расписании${stock < 5 ? ' ⚠️' : ''}`,
            review ? `🎬 <b>Ждут модерации: ${review}</b> — http://localhost:4101/clips` : 'Модерация пуста',
            rate?.fiveHour ? `Подписка: 5 ч ${Math.round(rate.fiveHour.utilization * 100)}% · неделя ${Math.round((rate.sevenDay?.utilization ?? 0) * 100)}%` : '',
            escalated.length ? `🛡 <b>Guardian ждёт тебя: ${escalated.length}</b> — ${escalated.slice(0, 3).map((i) => escapeHtml(i.summary)).join('; ')}` : '🛡 Проблем нет',
        ];
        return lines.filter((l, i, arr) => l !== '' || (arr[i - 1] !== '' && i > 0)).join('\n').trim();
    }
}
