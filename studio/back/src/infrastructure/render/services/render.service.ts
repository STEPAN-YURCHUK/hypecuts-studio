import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChildProcess, spawn } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises';
import { dirname, extname, isAbsolute, join } from 'path';
import { getRenderConfig } from 'src/config/render.config';
import { RenderConfig } from '../types/render-config.type';
import { RenderStreamerClipParams } from '../types/render-streamer-clip-params.type';
import { RenderSettingsClipParams } from '../types/render-settings-clip-params.type';
import { RenderResult } from '../types/render-result.type';

/**
 * Обёртка над утверждёнными python-шаблонами. Сам шаблон не трогаем — только аргументы и env.
 * Файл сначала пишется во временный `*.part.mp4` и переименовывается только после успеха:
 * готовый файл на диске = рендер точно завершён (на этом держится идемпотентность джобы).
 */
/** Рендер дольше этого — считаем зависшим. */
/** Кадр 0 темнее кадра 6 на столько (из 255) и меньше 60% его — значит пустой. */
const EMPTY_FIRST_FRAME_LUMA_GAP = 25;
const RENDER_HANG_TIMEOUT_MS = 4 * 60_000;

@Injectable()
export class RenderService implements OnApplicationShutdown {
    private readonly logger = new Logger(RenderService.name);
    private readonly config: RenderConfig;
    private readonly children = new Set<ChildProcess>();

    constructor(private readonly configService: ConfigService) {
        this.config = getRenderConfig(configService);
    }

    abs(path: string) {
        return isAbsolute(path) ? path : join(this.config.home, path);
    }

    exists(path: string) {
        return existsSync(this.abs(path));
    }

    async renderStreamerClip(params: RenderStreamerClipParams): Promise<RenderResult> {
        return await this.renderTo(params.outPath, (tmpOut) => ({
            script: '_work/clip_v3.py',
            args: [
                this.abs(params.sourcePath),
                String(params.startSec),
                String(params.lengthSec),
                params.hook1,
                params.hook2,
                params.killTimes.join(','),
                tmpOut,
            ],
            env: {
                GAME: params.game,
                STREAMER: params.streamer,
                SURL: params.streamerUrl,
                ...(params.platformPill ? { PLAT: params.platformPill } : {}),
                ...(params.cam ? { CAM: params.cam } : {}),
                ...(params.delogo ? { DELOGO: params.delogo } : {}),
            },
        }));
    }

    /** Клип в дизайне со страницы «Дизайны» (_work/design_clip.py). Аргументы — как у clip_v3.py. */
    async renderDesignClip(params: RenderStreamerClipParams & { spec: Record<string, any> }): Promise<RenderResult> {
        const specPath = this.abs(params.outPath).replace(/\.mp4$/, '.design.json');
        await mkdir(dirname(specPath), { recursive: true });
        await writeFile(specPath, JSON.stringify(params.spec));
        return await this.renderTo(params.outPath, (tmpOut) => ({
            script: '_work/design_clip.py',
            args: [specPath, this.abs(params.sourcePath), String(params.startSec), String(params.lengthSec), params.hook1, params.hook2, params.killTimes.join(','), tmpOut],
            env: {
                GAME: params.game,
                STREAMER: params.streamer,
                SURL: params.streamerUrl,
                ...(params.platformPill ? { PLAT: params.platformPill } : {}),
                ...(params.cam ? { CAM: params.cam } : {}),
                DELOGO: params.delogo || 'none',
            },
        }));
    }

    /**
     * Превью-кадр дизайна (PNG). renderer 'classic' — короткий рендер clip_v3.py и кадр из него,
     * иначе design_clip.py --preview (без распознавания речи, ~2 с).
     */
    async designPreview(input: {
        renderer: 'classic' | 'design';
        spec: Record<string, any>;
        sourcePath: string;
        atSec: number;
        hook1: string;
        hook2: string;
        streamer: string;
        streamerUrl: string;
        game: string;
        platformPill?: string | null;
        cam?: string | null;
        delogo?: string | null;
        outPng: string;
    }) {
        const out = this.abs(input.outPng);
        await mkdir(dirname(out), { recursive: true });
        const env = {
            HYPECUTS_HOME: this.config.home,
            GAME: input.game || 'WARZONE',
            STREAMER: input.streamer,
            SURL: input.streamerUrl,
            ...(input.platformPill ? { PLAT: input.platformPill } : {}),
            ...(input.cam ? { CAM: input.cam } : {}),
            DELOGO: input.delogo || 'none',
        };
        if (input.renderer === 'classic') {
            const mp4 = out.replace(/\.png$/, '.mp4');
            await this.exec(this.config.python, [join(this.config.home, '_work/clip_v3.py'), this.abs(input.sourcePath), String(input.atSec), '2', input.hook1, input.hook2, '', mp4], env, 180_000);
            await this.exec('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', mp4, '-frames:v', '1', out], {}, 60_000);
            await rm(mp4, { force: true });
            return out;
        }
        const specPath = out.replace(/\.png$/, '.json');
        await writeFile(specPath, JSON.stringify(input.spec));
        await this.exec(
            this.config.python,
            [join(this.config.home, '_work/design_clip.py'), specPath, this.abs(input.sourcePath), String(input.atSec), '1', input.hook1, input.hook2, '', out, '--preview'],
            env,
            120_000,
        );
        return out;
    }

    /**
     * Где вебка стримера в окне источника (_work/find_cam.py: неподвижное лицо на большинстве кадров).
     * null — вебки нет (или это аватар/VTuber): утверждённый шаблон без вебки не делаем.
     */
    async findCam(sourcePath: string, startSec: number, lengthSec: number): Promise<string | null> {
        const { stdout } = await this.exec(
            this.config.python,
            [join(this.config.home, '_work/find_cam.py'), this.abs(sourcePath), String(startSec), String(lengthSec)],
            { HYPECUTS_HOME: this.config.home },
            120_000,
        );
        const line = stdout.trim().split('\n').pop() || '{}';
        return (JSON.parse(line) as { cam: string | null }).cam;
    }

    async renderSettingsClip(params: RenderSettingsClipParams): Promise<RenderResult> {
        return await this.renderTo(params.outPath, (tmpOut) => ({
            script: '_work/settings_clip.py',
            args: [
                this.abs(params.sourcePath),
                String(params.startSec),
                String(params.lengthSec),
                params.hook1,
                params.hook2,
                params.sections.map((s) => `${s.at}:${s.label}`).join(','),
                tmpOut,
            ],
            env: { STREAMER: params.streamer, SURL: params.streamerUrl },
        }));
    }

    /** Клип кампании по шаблону `_work/campaign_clip.py` (монтаж сцен + панель + подписи + CTA). */
    async renderCampaignClip(spec: Record<string, any>, outPath: string): Promise<RenderResult> {
        const specPath = this.abs(outPath).replace(/\.mp4$/, '.spec.json');
        await mkdir(dirname(specPath), { recursive: true });
        await writeFile(specPath, JSON.stringify(spec, null, 2));
        return await this.renderTo(outPath, (tmpOut) => ({ script: '_work/campaign_clip.py', args: [specPath, tmpOut], env: {} }));
    }

    /**
     * Обзорные листы файла целиком (весь кадр, а не центр): fps кадров/с, cols×rows на лист,
     * подпись — секунда файла. Для выбора сцен из официального футажа кампаний.
     */
    async overviewSheets(sourcePath: string, outDir: string, fps: number, cols = 8, rows = 5): Promise<string[]> {
        await mkdir(this.abs(outDir), { recursive: true });
        const duration = await this.probeDuration(sourcePath);
        const chunk = (cols * rows) / fps;
        const sheets: string[] = [];
        for (let from = 0, i = 0; from < duration; from += chunk, i++) {
            const out = join(outDir, `overview_${String(i).padStart(2, '0')}.jpg`);
            if (!existsSync(this.abs(out))) {
                const label = `%{eif\\:t+${Math.round(from)}\\:d}`;
                await this.exec(
                    'ffmpeg',
                    ['-v', 'error', '-y', '-ss', String(from), '-t', String(chunk), '-i', this.abs(sourcePath),
                     '-vf', `fps=${fps},scale=240:-2,drawtext=fontfile=${this.fontFile()}:text='${label}':x=4:y=4:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.7,tile=${cols}x${rows}:padding=3,format=yuvj420p`,
                     '-frames:v', '1', '-vf', 'format=yuvj420p', '-q:v', '3', this.abs(out)],
                    {},
                    180_000,
                );
            }
            sheets.push(out);
        }
        return sheets;
    }

    /** Кадры для превью/проверки агентом: по одному jpg на каждую секунду из `atSec`. */
    async extractFrames(videoPath: string, atSec: number[], outDir: string): Promise<string[]> {
        await mkdir(this.abs(outDir), { recursive: true });
        const frames: string[] = [];
        for (const at of atSec) {
            const out = join(outDir, `f_${String(at).replace('.', '_')}.jpg`);
            await this.exec('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', this.abs(videoPath), '-frames:v', '1', '-vf', 'format=yuvj420p', '-q:v', '3', this.abs(out)], {}, 60_000);
            frames.push(out);
        }
        return frames;
    }

    /**
     * Анализ окна исходника для Editor: транскрипт со словами, громкость по секундам, пики.
     * `_work/studio_analyze.py` — вспомогательный скрипт Studio, утверждённый шаблон не трогает.
     */
    async analyzeWindow(sourcePath: string, startSec: number, lengthSec: number, outJson: string) {
        await mkdir(dirname(this.abs(outJson)), { recursive: true });
        await this.heavy(() =>
            this.exec(
                this.config.python,
                [join(this.config.home, '_work/studio_analyze.py'), this.abs(sourcePath), String(startSec), String(lengthSec), this.abs(outJson)],
                { HYPECUTS_HOME: this.config.home },
                this.config.timeoutMs,
            ),
        );
        return JSON.parse(await readFile(this.abs(outJson), 'utf8'));
    }

    /**
     * Листы кадров окна: центр экрана (там хитмаркеры и черепа киллов), 1 кадр/с,
     * 6×5 = 30 с на лист, на каждом кадре — секунда ИСХОДНИКА. Возвращает пути листов.
     */
    async contactSheets(sourcePath: string, startSec: number, lengthSec: number, outDir: string): Promise<string[]> {
        await mkdir(this.abs(outDir), { recursive: true });
        const sheets: string[] = [];
        for (let from = 0; from < lengthSec; from += 30) {
            const at = startSec + from;
            const out = join(outDir, `sheet_${String(Math.round(at)).padStart(5, '0')}.jpg`);
            const label = `%{eif\\:t+${Math.round(at)}\\:d}s`;
            await this.exec(
                'ffmpeg',
                [
                    '-v', 'error', '-y', '-ss', String(at), '-t', String(Math.min(30, lengthSec - from)), '-i', this.abs(sourcePath),
                    '-vf', `fps=1,crop=iw/2:ih/2:iw/4:ih/4,scale=320:-2,drawtext=fontfile=${this.fontFile()}:text='${label}':x=6:y=6:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.6,tile=6x5:padding=4,format=yuvj420p`,
                    '-frames:v', '1', '-q:v', '3', this.abs(out),
                ],
                {},
                120_000,
            );
            sheets.push(out);
        }
        return sheets;
    }

    /** Лист проверки готового клипа: `count` кадров во всю высоту 9:16 в один ряд, подписи — секунда клипа. */
    async clipSheet(videoPath: string, durationSec: number, out: string, count = 8): Promise<string> {
        await mkdir(dirname(this.abs(out)), { recursive: true });
        const fps = count / Math.max(1, durationSec);
        await this.exec(
            'ffmpeg',
            [
                '-v', 'error', '-y', '-i', this.abs(videoPath),
                '-vf', `fps=${fps.toFixed(4)},scale=270:-2,drawtext=fontfile=${this.fontFile()}:text='%{eif\\:t\\:d}s':x=6:y=6:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=${count}x1:padding=4,format=yuvj420p`,
                '-frames:v', '1', '-q:v', '3', this.abs(out),
            ],
            {},
            120_000,
        );
        return out;
    }

    /**
     * Полный кадр источника 1920x1080 с сеткой 100 px (подписи каждые 200 px) и красной рамкой текущего кропа вебки —
     * чтобы Editor мог по просьбе модератора выставить новый CAM="w:h:x:y".
     */
    async camSheet(sourcePath: string, atSec: number, cam: string | null, out: string): Promise<string> {
        await mkdir(dirname(this.abs(out)), { recursive: true });
        const font = this.fontFile();
        const labels: string[] = [];
        for (let x = 200; x < 1920; x += 200) labels.push(`drawtext=fontfile=${font}:text='${x}':x=${x + 4}:y=4:fontsize=26:fontcolor=yellow:box=1:boxcolor=black@0.7`);
        for (let y = 200; y < 1080; y += 200) labels.push(`drawtext=fontfile=${font}:text='${y}':x=4:y=${y + 4}:fontsize=26:fontcolor=yellow:box=1:boxcolor=black@0.7`);
        const [w, h, x, y] = (cam || '').split(':').map(Number);
        const box = cam && [w, h, x, y].every(Number.isFinite) ? [`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=red:t=4`] : [];
        await this.exec(
            'ffmpeg',
            [
                '-v', 'error', '-y', '-ss', String(Math.max(0, atSec)), '-i', this.abs(sourcePath), '-frames:v', '1',
                '-vf', ['scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2', 'drawgrid=w=100:h=100:t=1:c=white@0.35', ...box, ...labels, 'format=yuvj420p'].join(','),
                '-q:v', '3', this.abs(out),
            ],
            {},
            60_000,
        );
        return out;
    }

    async probeDuration(videoPath: string): Promise<number> {
        const { stdout } = await this.exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', this.abs(videoPath)], {}, 30_000);
        return parseFloat(stdout.trim());
    }

    private fontFile() {
        return join(this.config.home, '_work/fonts/InterDisplay-Bold.otf');
    }

    onApplicationShutdown() {
        for (const child of this.children) child.kill('SIGKILL');
    }

    /** Яркость кадра n (0–255) — для проверки пустого начала. */
    private async frameLuma(videoPath: string, n: number): Promise<number> {
        const { stdout } = await this.exec(
            'ffmpeg',
            ['-v', 'error', '-i', videoPath, '-vf', `select=eq(n\\,${n}),signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`, '-frames:v', '1', '-f', 'null', '-'],
            {},
            60_000,
        );
        return Number(/YAVG=([0-9.]+)/.exec(stdout)?.[1] ?? NaN);
    }

    /** Пустой первый кадр (видео ещё не началось — только фон панели): рендер считаем упавшим, джоба повторится. */
    private async assertFirstFrame(videoPath: string) {
        const first = await this.frameLuma(videoPath, 0);
        const next = await this.frameLuma(videoPath, 6);
        if (Number.isFinite(first) && Number.isFinite(next) && next - first > EMPTY_FIRST_FRAME_LUMA_GAP && first < next * 0.6) {
            throw new Error(`empty first frame (luma ${first.toFixed(0)} vs ${next.toFixed(0)} at frame 6)`);
        }
    }

    private async renderTo(
        outPath: string,
        build: (tmpOut: string) => { script: string; args: string[]; env: Record<string, string> },
    ): Promise<RenderResult> {
        const finalOut = this.abs(outPath);
        const tmpOut = finalOut.slice(0, -extname(finalOut).length) + '.part.mp4';
        await mkdir(dirname(finalOut), { recursive: true });
        await rm(tmpOut, { force: true });

        const { script, args, env } = build(tmpOut);
        const startedAt = Date.now();
        try {
            // Рендер клипа идёт 10–60 с: зависший процесс убиваем через 4 мин, а не через 10 (джоба повторится)
            const { stdout, stderr } = await this.heavy(() =>
                this.exec(this.config.python, [join(this.config.home, script), ...args], { ...env, HYPECUTS_HOME: this.config.home }, Math.min(this.config.timeoutMs, RENDER_HANG_TIMEOUT_MS)),
            );
            // Клип стримера: кадр 0 — обложка в плеере и TikTok, он не может быть пустой панелью
            if (/(clip_v3|design_clip)\.py$/.test(script)) await this.assertFirstFrame(tmpOut);
            await rename(tmpOut, finalOut);
            const durationSec = await this.probeDuration(finalOut);
            const log = (stdout + '\n' + stderr).trim().split('\n').slice(-5).join('\n');
            return { outPath, durationSec, renderMs: Date.now() - startedAt, log };
        } catch (error) {
            await rm(tmpOut, { force: true });
            throw error;
        }
    }

    /**
     * Тяжёлые python-задачи (Whisper + ffmpeg: рендер, анализ окна) — строго по одной. Два Whisper
     * параллельно на этом Mac однажды намертво зависли (клип #86, 12.11) — очередь mech параллельна (2 слота).
     */
    private heavyChain: Promise<unknown> = Promise.resolve();
    private heavy<T>(fn: () => Promise<T>): Promise<T> {
        const run = this.heavyChain.then(fn, fn);
        this.heavyChain = run.catch(() => undefined);
        return run;
    }

    private exec(bin: string, args: string[], env: Record<string, string>, timeoutMs: number) {
        return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
            const child = spawn(bin, args, {
                cwd: this.config.home,
                env: { ...process.env, ...env },
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            this.children.add(child);
            let stdout = '';
            let stderr = '';
            child.stdout.on('data', (c) => (stdout += c));
            child.stderr.on('data', (c) => (stderr += c));
            const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
            child.on('error', (error) => {
                clearTimeout(timer);
                this.children.delete(child);
                reject(error);
            });
            child.on('close', (code, signal) => {
                clearTimeout(timer);
                this.children.delete(child);
                if (code === 0) return resolve({ stdout, stderr });
                reject(new Error(`${bin.split('/').pop()} exited ${code ?? signal}: ${stderr.trim().slice(-1500)}`));
            });
        });
    }
}
