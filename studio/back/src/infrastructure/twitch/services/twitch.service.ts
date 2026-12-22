import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { mkdir, rename, rm, stat, writeFile } from 'fs/promises';
import { dirname, extname } from 'path';
import { MIN_WINDOW_BYTES, TWITCH_CHAT_MAX_PAGES, TWITCH_CLIENT_ID, TWITCH_GQL_DELAY_MS, TWITCH_GQL_RETRY_DELAYS_MS, TWITCH_GQL_URL } from '../constants/twitch.constants';
import { TwitchChannel, TwitchChatMinute, TwitchClip, TwitchGameInfo, TwitchUserInfo, TwitchVod } from '../types/twitch.types';

/** Период клипов Twitch по числу дней: дальше месяца — за всё время. */
const clipsPeriod = (days: number) => (days <= 1 ? 'LAST_DAY' : days <= 7 ? 'LAST_WEEK' : days <= 31 ? 'LAST_MONTH' : 'ALL_TIME');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Twitch без авторизации: публичный GQL веб-плеера + usher (m3u8 VOD).
 * Курсорная пагинация чата закрыта integrity-проверкой, поэтому чат читаем «прыжками»
 * по contentOffsetSeconds: следующий запрос — с последней секунды предыдущей страницы.
 */
@Injectable()
export class TwitchService {
    private readonly logger = new Logger(TwitchService.name);

    async channel(login: string, periodDays = 7): Promise<TwitchChannel> {
        const data = await this.gql(
            `query($l:String!,$p:ClipsPeriod){ user(login:$l){ login displayName stream{ id }
                videos(first:20, type:ARCHIVE, sort:TIME){ edges{ node{ id title lengthSeconds createdAt game{ name } } } }
                clips(first:20, criteria:{ period:$p, sort:VIEWS_DESC }){ edges{ node{ slug title viewCount durationSeconds createdAt videoOffsetSeconds video{ id } game{ name } } } } } }`,
            { l: login, p: clipsPeriod(periodDays) },
        );
        const user = data.user;
        if (!user) throw new Error(`twitch user ${login} not found`);
        return {
            login: user.login,
            displayName: user.displayName,
            isLive: Boolean(user.stream),
            vods: user.videos.edges.map(({ node }) => ({
                id: node.id,
                title: node.title,
                lengthSeconds: node.lengthSeconds,
                createdAt: node.createdAt,
                game: node.game?.name || null,
            })),
            clips: user.clips.edges.map(({ node }) => ({
                slug: node.slug,
                title: node.title,
                viewCount: node.viewCount,
                durationSeconds: node.durationSeconds,
                createdAt: node.createdAt,
                vodId: node.video?.id || null,
                vodOffsetSeconds: node.videoOffsetSeconds ?? null,
                game: node.game?.name || null,
            })),
        };
    }

    /** Карточка канала для страницы «Источники» (и проверка, что логин существует). */
    async userInfo(login: string): Promise<TwitchUserInfo | null> {
        const data = await this.gql(
            `query($l:String!){ user(login:$l){ login displayName profileImageURL(width:70) followers{ totalCount } lastBroadcast{ game{ name } startedAt } stream{ id } } }`,
            { l: login },
        );
        const u = data.user;
        if (!u) return null;
        return {
            login: u.login,
            displayName: u.displayName,
            imageUrl: u.profileImageURL || null,
            followers: u.followers?.totalCount ?? 0,
            lastGame: u.lastBroadcast?.game?.name || null,
            lastStreamAt: u.lastBroadcast?.startedAt || null,
            isLive: Boolean(u.stream),
        };
    }

    /** Поиск категории Twitch по названию — для «＋ Игра» (подсказки с обложками и зрителями). */
    async searchGames(query: string): Promise<TwitchGameInfo[]> {
        const data = await this.gql(
            `query($q:String!){ searchCategories(query:$q, first:8){ edges{ node{ name viewersCount boxArtURL(width:72,height:96) } } } }`,
            { q: query },
        );
        return (data.searchCategories?.edges || []).map(({ node }) => ({ name: node.name, imageUrl: node.boxArtURL || null, viewers: node.viewersCount ?? 0 }));
    }

    async gameInfo(name: string): Promise<TwitchGameInfo | null> {
        const data = await this.gql(`query($n:String!){ game(name:$n){ name viewersCount boxArtURL(width:72,height:96) } }`, { n: name });
        const g = data.game;
        return g ? { name: g.name, imageUrl: g.boxArtURL || null, viewers: g.viewersCount ?? 0 } : null;
    }

    /** Самые просматриваемые клипы категории за период (любые стримеры). */
    async gameClips(name: string, periodDays: number, languages: string[], first = 40): Promise<TwitchClip[]> {
        const data = await this.gql(
            `query($n:String!,$p:ClipsPeriod,$lang:[Language!]){ game(name:$n){ clips(first:${first}, criteria:{ period:$p, sort:VIEWS_DESC, languages:$lang }){ edges{ node{
                slug title viewCount durationSeconds createdAt videoOffsetSeconds video{ id } game{ name } broadcaster{ login displayName } } } } } }`,
            { n: name, p: clipsPeriod(periodDays), lang: languages.length ? languages : null },
        );
        if (!data.game) throw new Error(`twitch game "${name}" not found`);
        return data.game.clips.edges.map(({ node }) => ({
            slug: node.slug,
            title: node.title,
            viewCount: node.viewCount,
            durationSeconds: node.durationSeconds,
            createdAt: node.createdAt,
            vodId: node.video?.id || null,
            vodOffsetSeconds: node.videoOffsetSeconds ?? null,
            game: node.game?.name || name,
            broadcasterLogin: node.broadcaster?.login,
            broadcasterName: node.broadcaster?.displayName,
        }));
    }

    /** Сам клип Twitch в файл (yt-dlp) — когда VOD недоступен (удалён / только для сабов). */
    async downloadClip(slug: string, absOut: string) {
        await mkdir(dirname(absOut), { recursive: true });
        const tmp = absOut.slice(0, -extname(absOut).length) + '.part' + extname(absOut);
        await rm(tmp, { force: true });
        await new Promise<void>((resolve, reject) => {
            const child = spawn('yt-dlp', ['-q', '--no-warnings', '-f', 'best[height<=1080]', '--remux-video', 'mp4', '-o', tmp, `https://clips.twitch.tv/${slug}`]);
            let stderr = '';
            child.stderr.on('data', (c) => (stderr += c));
            const timer = setTimeout(() => child.kill('SIGKILL'), 5 * 60_000);
            child.on('error', reject);
            child.on('close', (code) => {
                clearTimeout(timer);
                code === 0 ? resolve() : reject(new Error(`yt-dlp clip ${slug} exited ${code}: ${stderr.slice(-400)}`));
            });
        });
        await rename(tmp, absOut);
    }

    /** Чат VOD по минутам. Если чат слишком быстрый для лимита страниц — шагаем крупнее. */
    async chatByMinute(vodId: string, lengthSeconds: number, fromSec = 0): Promise<TwitchChatMinute[]> {
        const minutes = new Map<number, TwitchChatMinute>();
        let offset = Math.max(0, Math.floor(fromSec));
        let pages = 0;
        while (offset < lengthSeconds && pages < TWITCH_CHAT_MAX_PAGES) {
            const data = await this.gql(
                `query($id:ID!,$o:Int){ video(id:$id){ comments(contentOffsetSeconds:$o){ edges{ node{ contentOffsetSeconds message{ fragments{ text } } } } } } }`,
                { id: vodId, o: offset },
            );
            pages++;
            const edges = data.video?.comments?.edges || [];
            if (!edges.length) break;
            for (const { node } of edges) {
                const minute = Math.floor(node.contentOffsetSeconds / 60);
                const entry = minutes.get(minute) || { minute, count: 0, samples: [] };
                entry.count++;
                const text = node.message.fragments.map((f) => f.text).join('').trim();
                // Команды бота (!scuf) и ссылки — не реакция зрителей
                if (text && !text.startsWith('!') && !/https?:\/\//.test(text) && entry.samples.length < 6) entry.samples.push(text.slice(0, 60));
                minutes.set(minute, entry);
            }
            const last = edges[edges.length - 1].node.contentOffsetSeconds;
            // Осталось страниц меньше, чем минут, — прыгаем шире, чтобы покрыть весь VOD
            const budgetStep = (lengthSeconds - last) / Math.max(1, TWITCH_CHAT_MAX_PAGES - pages);
            offset = Math.max(last + 1, offset + 1, Math.round(last + Math.max(0, budgetStep - 60)));
        }
        this.logger.log(`chat ${vodId}: ${pages} pages, ${minutes.size} minutes`);
        return [...minutes.values()].sort((a, b) => a.minute - b.minute);
    }

    /**
     * Ссылка из подсказки → момент VOD: клип (clips.twitch.tv/<slug>, twitch.tv/<user>/clip/<slug>)
     * или VOD с таймкодом (twitch.tv/videos/<id>?t=1h2m3s).
     */
    async resolveLink(url: string): Promise<{ login: string; vod: TwitchVod; at: number; title: string; durationSeconds: number }> {
        const clipSlug = /clips\.twitch\.tv\/([\w-]+)/.exec(url)?.[1] || /twitch\.tv\/[\w]+\/clip\/([\w-]+)/.exec(url)?.[1];
        if (clipSlug) {
            const data = await this.gql(
                `query($s:ID!){ clip(slug:$s){ title durationSeconds videoOffsetSeconds broadcaster{ login } game{ name } video{ id title lengthSeconds createdAt game{ name } } } }`,
                { s: clipSlug },
            );
            const clip = data.clip;
            if (!clip?.video) throw new Error('clip has no VOD (deleted or expired) — нужен клип с живым VOD');
            return {
                login: clip.broadcaster.login,
                vod: { id: clip.video.id, title: clip.video.title, lengthSeconds: clip.video.lengthSeconds, createdAt: clip.video.createdAt, game: clip.video.game?.name || clip.game?.name || null },
                at: clip.videoOffsetSeconds,
                title: clip.title,
                durationSeconds: clip.durationSeconds,
            };
        }
        const vodId = /twitch\.tv\/videos\/(\d+)/.exec(url)?.[1];
        if (vodId) {
            const t = /[?&]t=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(url);
            const at = t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0;
            const data = await this.gql(`query($id:ID!){ video(id:$id){ id title lengthSeconds createdAt owner{ login } game{ name } } }`, { id: vodId });
            const v = data.video;
            if (!v) throw new Error(`vod ${vodId} not found`);
            return {
                login: v.owner.login,
                vod: { id: v.id, title: v.title, lengthSeconds: v.lengthSeconds, createdAt: v.createdAt, game: v.game?.name || null },
                at,
                title: v.title,
                durationSeconds: 0,
            };
        }
        throw new Error('unsupported link: нужен клип Twitch или VOD (twitch.tv/videos/…?t=…)');
    }

    /** m3u8 исходного качества (chunked = 1080p60) — для ffmpeg. */
    async vodPlaylist(vodId: string): Promise<string> {
        const data = await this.gql(
            `query($id:ID!){ videoPlaybackAccessToken(id:$id, params:{ platform:"web", playerBackend:"mediaplayer", playerType:"site" }){ value signature } }`,
            { id: vodId },
        );
        const token = data.videoPlaybackAccessToken;
        const params = new URLSearchParams({ sig: token.signature, token: token.value, allow_source: 'true', allow_audio_only: 'true' });
        const master = await (await fetch(`https://usher.ttvnw.net/vod/${vodId}.m3u8?${params}`)).text();
        const variants = master.split('\n').filter((l) => l.startsWith('http'));
        const best = variants.find((l) => l.includes('/chunked/')) || variants[0];
        if (!best) throw new Error(`no playlist for vod ${vodId}`);
        return best.trim();
    }

    /**
     * Окно VOD в файл (copy, без перекодирования): ~12 с на минуту 1080p60.
     * ffmpeg режет по ключевым кадрам — файл может начаться на пару секунд раньше startSec.
     */
    async downloadWindow(vodId: string, startSec: number, lengthSec: number, absOut: string) {
        const playlistUrl = await this.vodPlaylist(vodId);
        await mkdir(dirname(absOut), { recursive: true });
        const tmp = absOut.slice(0, -extname(absOut).length) + '.part' + extname(absOut);
        await rm(tmp, { force: true });
        // Свой плейлист только из нужных сегментов: `-ss` по удалённому HLS у Twitch (fMP4) тянет весь VOD
        // с начала, на длинных эфирах это минуты и битые кадры
        const { playlist, offset } = await this.trimPlaylist(playlistUrl, startSec, lengthSec);
        const local = `${tmp}.m3u8`;
        await writeFile(local, playlist);
        await new Promise<void>((resolve, reject) => {
            const child = spawn('ffmpeg', [
                '-v', 'error', '-y',
                '-protocol_whitelist', 'file,http,https,tcp,tls,crypto',
                '-i', local,
                '-ss', String(offset), '-t', String(lengthSec),
                '-c', 'copy', '-f', 'mpegts', tmp,
            ]);
            let stderr = '';
            child.stderr.on('data', (c) => (stderr += c));
            const timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60_000);
            child.on('error', reject);
            child.on('close', (code) => {
                clearTimeout(timer);
                code === 0 ? resolve() : reject(new Error(`ffmpeg vod download exited ${code}: ${stderr.slice(-500)}`));
            });
        });
        await rm(local, { force: true });
        // ffmpeg может выйти с 0 и пустым файлом: окно за концом VOD (эфир ещё идёт / VOD обрезан)
        const size = (await stat(tmp).catch(() => null))?.size || 0;
        if (size < MIN_WINDOW_BYTES) {
            await rm(tmp, { force: true });
            throw new Error(`vod ${vodId} window ${startSec}s is empty (${size} B) — beyond the end of the VOD or not available yet`);
        }
        await rename(tmp, absOut);
    }

    /**
     * Медиаплейлист VOD → плейлист только с сегментами окна [startSec, startSec+lengthSec] (+ init-сегмент fMP4).
     * `offset` — сколько секунд от начала первого взятого сегмента до startSec.
     */
    private async trimPlaylist(url: string, startSec: number, lengthSec: number) {
        const text = await (await fetch(url)).text();
        const base = url.slice(0, url.lastIndexOf('/') + 1);
        const abs = (u: string) => (/^https?:/.test(u) ? u : base + u);
        const header: string[] = [];
        const segments: { duration: number; lines: string[] }[] = [];
        let pending: string[] = [];
        for (const raw of text.split('\n')) {
            const line = raw.trim();
            if (!line || line === '#EXT-X-ENDLIST') continue;
            if (line.startsWith('#EXT-X-MAP:')) {
                header.push(line.replace(/URI="([^"]+)"/, (_, u) => `URI="${abs(u)}"`));
            } else if (line.startsWith('#EXTINF:')) {
                pending.push(line);
            } else if (line.startsWith('#')) {
                if (!segments.length && !pending.length && /^#EXT(M3U|-X-VERSION|-X-TARGETDURATION)/.test(line)) header.push(line);
            } else {
                segments.push({ duration: parseFloat(pending.find((l) => l.startsWith('#EXTINF:')).slice(8)) || 0, lines: [...pending, abs(line)] });
                pending = [];
            }
        }
        let t = 0;
        let first = -1;
        let firstStart = 0;
        const picked: string[] = [];
        for (const seg of segments) {
            const end = t + seg.duration;
            if (end > startSec && t < startSec + lengthSec) {
                if (first < 0) {
                    first = picked.length;
                    firstStart = t;
                }
                picked.push(...seg.lines);
            }
            t = end;
        }
        if (!picked.length) throw new Error(`vod window ${startSec}s is beyond the end of the VOD (${Math.round(t)} s)`);
        if (!header.some((l) => l.startsWith('#EXTM3U'))) header.unshift('#EXTM3U');
        const playlist = [...header, '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-MEDIA-SEQUENCE:0', ...picked, '#EXT-X-ENDLIST', ''].join('\n');
        return { playlist, offset: Math.max(0, Math.round((startSec - firstStart) * 10) / 10) };
    }

    /**
     * Главы VOD по играм (смена категории во время эфира): xQc начинает в Just Chatting, а GTA включает
     * через час — фильтр по игре VOD (первой категории) такие эфиры терял. Пусто — глав нет.
     */
    async vodChapters(vodId: string): Promise<{ start: number; length: number; game: string }[]> {
        const data = await this.gql(
            `query($id:ID!){ video(id:$id){ moments(first:50, momentRequestType: VIDEO_CHAPTER_MARKERS){ edges{ node{ positionMilliseconds durationMilliseconds description details{ ... on GameChangeMomentDetails{ game{ name } } } } } } } }`,
            { id: vodId },
        ).catch(() => null);
        return (data?.video?.moments?.edges || []).map(({ node }) => ({
            start: Math.round(node.positionMilliseconds / 1000),
            length: Math.round(node.durationMilliseconds / 1000),
            game: node.details?.game?.name || node.description || '',
        }));
    }

    /** GQL Twitch иногда отвечает «service error» / 5xx — это их временный сбой: повторяем с паузой. */
    private async gql(query: string, variables: Record<string, any>) {
        let lastError: Error;
        for (let attempt = 0; attempt < TWITCH_GQL_RETRY_DELAYS_MS.length + 1; attempt++) {
            if (attempt) await sleep(TWITCH_GQL_RETRY_DELAYS_MS[attempt - 1]);
            await sleep(TWITCH_GQL_DELAY_MS);
            try {
                const response = await fetch(TWITCH_GQL_URL, {
                    method: 'POST',
                    headers: { 'Client-ID': TWITCH_CLIENT_ID, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ query, variables }),
                });
                if (response.status >= 500) throw new Error(`twitch gql: http ${response.status}`);
                const data = await response.json();
                if (data.errors?.length) {
                    const message = `twitch gql: ${data.errors.map((e) => e.message).join('; ')}`;
                    // Ошибка запроса (не сбой Twitch) — повтор не поможет
                    if (!/service error|timeout|internal|unavailable|rate/i.test(message)) throw Object.assign(new Error(message), { final: true });
                    throw new Error(message);
                }
                return data.data;
            } catch (error) {
                if (error.final) throw error;
                lastError = error;
            }
        }
        throw lastError;
    }
}
