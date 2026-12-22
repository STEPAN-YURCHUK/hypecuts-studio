import { Injectable } from '@nestjs/common';
import { spawn } from 'child_process';
import { PostMetrics } from '../types/post-metrics.type';

/**
 * Метрики поста без API-ключей: `yt-dlp --dump-json` читает публичную страницу.
 * TikTok и YouTube — просмотры/лайки/комментарии; Instagram без входа — только лайки/комментарии.
 */
@Injectable()
export class YtdlpService {
    /** Последние видео профиля TikTok: id-ссылка, время публикации, текст. ~7 с на 5 видео. */
    async recentTikTok(profileUrl: string, count = 5): Promise<{ url: string; timestamp: number; description: string }[]> {
        const out = await this.run(['--playlist-end', String(count), '--dump-json', '--no-warnings', profileUrl]);
        return out
            .split('\n')
            .filter((l) => l.trim().startsWith('{'))
            .map((l) => JSON.parse(l))
            .map((d) => ({ url: d.webpage_url, timestamp: d.timestamp, description: d.description || '' }));
    }

    async metrics(url: string): Promise<PostMetrics> {
        const json = await this.run(['--skip-download', '--dump-json', '--no-warnings', '--no-playlist', url]);
        const data = JSON.parse(json);
        const num = (v: unknown) => (typeof v === 'number' ? v : null);
        return {
            views: num(data.view_count),
            likes: num(data.like_count),
            comments: num(data.comment_count),
            shares: num(data.repost_count),
        };
    }

    private run(args: string[]) {
        return new Promise<string>((resolve, reject) => {
            const child = spawn('yt-dlp', args);
            let out = '';
            let err = '';
            child.stdout.on('data', (c) => (out += c));
            child.stderr.on('data', (c) => (err += c));
            const timer = setTimeout(() => child.kill('SIGKILL'), 90_000);
            child.on('error', reject);
            child.on('close', (code) => {
                clearTimeout(timer);
                code === 0 ? resolve(out) : reject(new Error(`yt-dlp exited ${code}: ${err.trim().slice(-300)}`));
            });
        });
    }
}
