import { Clip } from 'src/modules/clip-manager/clip/models/clip.model';
import { PostPlatformEnum } from '../enums/post-platform.enum';

/**
 * Подпись по умолчанию — в стиле уже вышедших постов («… 🎮 Credit: JoeWo — twitch.tv/joewo #warzone …»).
 * Если Editor/модератор записал clip.caption — берём её. YouTube: свой title, в подписи #shorts.
 */
export const buildCaption = (clip: Clip, platform: PostPlatformEnum): string => {
    const base = clip.caption?.trim() || defaultCaption(clip);
    if (platform === PostPlatformEnum.YOUTUBE && !/#shorts/i.test(base)) {
        return `${base} #shorts`;
    }
    return base;
};

export const buildYoutubeTitle = (clip: Clip): string => {
    const raw = clip.youtubeTitle?.trim() || [clip.hook1, clip.hook2].filter(Boolean).map(titleCase).join(' — ');
    return raw.slice(0, 100);
};

/** Posty принимает HTML: каждая строка — в <p>. */
export const toPostyHtml = (text: string): string =>
    text
        .split('\n')
        .map((line) => `<p>${escape(line)}</p>`)
        .join('');

const defaultCaption = (clip: Clip): string => {
    const tag = (clip.streamer || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const hook = [clip.hook1, clip.hook2].filter(Boolean).map(titleCase).join(' — ');
    const credit = clip.streamer ? ` 🎮 Credit: ${clip.streamer}${clip.meta?.streamerUrl ? ` — ${clip.meta.streamerUrl}` : ''}` : '';
    return `${hook} 😳${credit} #warzone #callofduty${tag ? ` #${tag}` : ''} #gaming`;
};

const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
