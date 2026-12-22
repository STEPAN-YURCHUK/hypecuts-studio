import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { mkdtemp, mkdir, readdir, readFile, rename, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, extname, join } from 'path';
import { TwitchChatMinute } from 'src/infrastructure/twitch/types/twitch.types';
import { YoutubeChannel, YoutubeStream } from '../types/youtube.types';

/**
 * YouTube-стримеры без API-ключа — через yt-dlp: список прошедших эфиров канала (/streams),
 * повтор чата (live_chat) по минутам — те же «пики чата», что у Twitch, — и скачивание окна.
 */
@Injectable()
export class YoutubeService {
    private readonly logger = new Logger(YoutubeService.name);

    /** @handle из ссылки/ника: youtube.com/@DiazBiffle, @DiazBiffle, DiazBiffle. */
    handleFrom(input: string): string | null {
        const m = input.trim().match(/(?:youtube\.com\/)?@([A-Za-z0-9._-]{3,30})/) || input.trim().match(/^([A-Za-z0-9._-]{3,30})$/);
        return m ? m[1] : null;
    }

    async channel(handle: string): Promise<YoutubeChannel | null> {
        try {
            const d = JSON.parse(await this.run(['--flat-playlist', '-J', '--playlist-items', '1', `https://www.youtube.com/@${handle}/videos`], 60_000));
            const avatar = (d.thumbnails || []).find((t) => t.id === 'avatar_uncropped');
            return {
                handle: String(d.uploader_id || `@${handle}`).replace(/^@/, ''),
                name: d.channel || d.uploader || handle,
                imageUrl: avatar?.url || null,
                followers: d.channel_follower_count ?? 0,
            };
        } catch (error) {
            this.logger.warn(`youtube channel @${handle}: ${error.message}`);
            return null;
        }
    }

    /**
     * Свежие эфиры (вкладка «Трансляции») И обычные видео (вкладка «Видео») канала за `maxAgeDays`.
     * Shorts не берём: это уже готовые нарезки — перезалив чужого шорта = «неоригинальный контент».
     * Дата есть только в полной карточке видео — смотрим первые несколько с каждой вкладки (~3 с на видео).
     */
    async recentVideos(handle: string, maxAgeDays: number, limit = 5): Promise<YoutubeStream[]> {
        const list = async (tab: string) =>
            JSON.parse(await this.run(['--flat-playlist', '-J', '--playlist-items', `1-${limit}`, `https://www.youtube.com/@${handle}/${tab}`], 60_000)).entries || [];
        const since = Date.now() - maxAgeDays * 86400_000;
        const result: YoutubeStream[] = [];
        for (const tab of ['streams', 'videos'] as const) {
            const entries = await list(tab).catch(() => []);
            for (const e of entries) {
                if (e.live_status === 'is_live' || e.live_status === 'is_upcoming') continue;
                if (result.some((r) => r.id === e.id)) continue;
                const d = JSON.parse(await this.run(['-J', '--skip-download', '--no-warnings', `https://www.youtube.com/watch?v=${e.id}`], 60_000).catch(() => 'null'));
                if (!d) continue;
                const ts = (d.release_timestamp || d.timestamp) * 1000;
                if (!ts || ts < since) break; // список от новых к старым
                if ((d.duration || 0) < 90) continue; // шорты/тизеры
                result.push({
                    id: d.id,
                    title: d.title,
                    lengthSeconds: d.duration || 0,
                    createdAt: new Date(ts).toISOString(),
                    kind: tab === 'streams' || d.was_live ? 'stream' : 'video',
                    viewCount: d.view_count || 0,
                    heatmap: (d.heatmap || []).map((h) => ({ start: h.start_time, length: h.end_time - h.start_time, value: h.value })),
                });
            }
        }
        return result;
    }

    /**
     * Таймкоды из топ-комментариев («4:32 lol») — зрители сами отмечают лучшие места.
     * Группы по 30 с: сколько комментов указали туда, сумма лайков, примеры.
     */
    async commentTimestamps(videoId: string, maxComments = 150): Promise<{ at: number; count: number; likes: number; samples: string[] }[]> {
        try {
            const d = JSON.parse(
                await this.run(['--skip-download', '--no-warnings', '--write-comments', '--extractor-args', `youtube:max_comments=${maxComments},all,0;comment_sort=top`, '-J', `https://www.youtube.com/watch?v=${videoId}`], 120_000),
            );
            const buckets = new Map<number, { at: number; count: number; likes: number; samples: string[] }>();
            for (const c of d.comments || []) {
                const text = String(c.text || '');
                for (const m of text.matchAll(/(?:^|[^\d:])(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?![\d:])/g)) {
                    const at = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
                    if (Number(m[3]) > 59 || at > (d.duration || Infinity)) continue;
                    const key = Math.floor(at / 30);
                    const b = buckets.get(key) || { at, count: 0, likes: 0, samples: [] };
                    b.count++;
                    b.likes += Number(c.like_count || 0);
                    if (b.samples.length < 3) b.samples.push(text.replace(/\s+/g, ' ').slice(0, 80));
                    buckets.set(key, b);
                }
            }
            return [...buckets.values()].sort((a, b) => b.count * 5 + b.likes - (a.count * 5 + a.likes));
        } catch (error) {
            this.logger.warn(`youtube comments ${videoId}: ${error.message}`);
            return [];
        }
    }

    /** Повтор чата эфира по минутам (число сообщений + пара примеров). Пусто, если чата нет. */
    async chatByMinute(videoId: string): Promise<TwitchChatMinute[]> {
        const dir = await mkdtemp(join(tmpdir(), 'ytchat-'));
        try {
            await this.run(['-q', '--skip-download', '--write-subs', '--sub-langs', 'live_chat', '-o', join(dir, 'c.%(ext)s'), `https://www.youtube.com/watch?v=${videoId}`], 10 * 60_000);
            const file = (await readdir(dir)).find((f) => f.endsWith('.json'));
            if (!file) return [];
            const minutes = new Map<number, TwitchChatMinute>();
            for (const line of (await readFile(join(dir, file), 'utf8')).split('\n')) {
                if (!line.trim()) continue;
                const action = JSON.parse(line).replayChatItemAction;
                if (!action) continue;
                const minute = Math.floor(Number(action.videoOffsetTimeMsec || 0) / 60000);
                for (const a of action.actions || []) {
                    const item = a.addChatItemAction?.item?.liveChatTextMessageRenderer;
                    if (!item) continue;
                    const text = (item.message?.runs || []).map((r) => r.text || r.emoji?.shortcuts?.[0] || '').join('');
                    const m = minutes.get(minute) || { minute, count: 0, samples: [] };
                    m.count++;
                    if (m.samples.length < 4 && text.trim()) m.samples.push(text.slice(0, 80));
                    minutes.set(minute, m);
                }
            }
            return [...minutes.values()].sort((a, b) => a.minute - b.minute);
        } finally {
            await rm(dir, { recursive: true, force: true });
        }
    }

    /** Окно эфира в файл (1080p и ниже, mp4). */
    async downloadWindow(videoId: string, startSec: number, lengthSec: number, absOut: string) {
        await mkdir(dirname(absOut), { recursive: true });
        const tmp = absOut.slice(0, -extname(absOut).length) + '.part' + extname(absOut);
        await rm(tmp, { force: true });
        await this.run(
            [
                '-q',
                '--no-warnings',
                '-f',
                'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]',
                '--download-sections',
                `*${startSec}-${startSec + lengthSec}`,
                '--force-keyframes-at-cuts',
                '--merge-output-format',
                'mp4',
                '-o',
                tmp,
                `https://www.youtube.com/watch?v=${videoId}`,
            ],
            15 * 60_000,
        );
        await rename(tmp, absOut);
    }

    private run(args: string[], timeoutMs: number) {
        return new Promise<string>((resolve, reject) => {
            const child = spawn('yt-dlp', args);
            let out = '';
            let err = '';
            child.stdout.on('data', (c) => (out += c));
            child.stderr.on('data', (c) => (err += c));
            const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
            child.on('error', reject);
            child.on('close', (code) => {
                clearTimeout(timer);
                code === 0 ? resolve(out) : reject(new Error(`yt-dlp exited ${code}: ${err.trim().slice(-300)}`));
            });
        });
    }
}
