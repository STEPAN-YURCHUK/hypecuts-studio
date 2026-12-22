import { buildCaption, buildYoutubeTitle, toPostyHtml } from './post-content.util';
import { PostPlatformEnum } from '../enums/post-platform.enum';

const clip = (patch: Record<string, any> = {}) =>
    ({ hook1: 'RELOAD PLEASE', hook2: 'JOEWO BEGS HIS TEAM', streamer: 'JoeWo', caption: null, youtubeTitle: null, meta: { streamerUrl: 'twitch.tv/joewo' }, ...patch }) as any;

describe('post-content.util', () => {
    it('подпись Editor берётся как есть', () => {
        expect(buildCaption(clip({ caption: 'Hello #warzone' }), PostPlatformEnum.TIKTOK)).toBe('Hello #warzone');
    });

    it('YouTube получает #shorts ровно один раз', () => {
        expect(buildCaption(clip({ caption: 'Hi' }), PostPlatformEnum.YOUTUBE)).toBe('Hi #shorts');
        expect(buildCaption(clip({ caption: 'Hi #Shorts' }), PostPlatformEnum.YOUTUBE)).toBe('Hi #Shorts');
    });

    it('подпись по умолчанию — с кредитом стримера и его ссылкой', () => {
        const c = buildCaption(clip(), PostPlatformEnum.TIKTOK);
        expect(c).toContain('Credit: JoeWo — twitch.tv/joewo');
        expect(c).toContain('#joewo');
    });

    it('заголовок YouTube ≤ 100 символов', () => {
        expect(buildYoutubeTitle(clip({ youtubeTitle: 'T'.repeat(150) }))).toHaveLength(100);
    });

    it('HTML Posty: строки в <p>, спецсимволы экранированы', () => {
        expect(toPostyHtml('a < b\n#Ad')).toBe('<p>a &lt; b</p><p>#Ad</p>');
    });
});
