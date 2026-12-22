import { postUrlKey } from './post-url-key.util';

describe('postUrlKey', () => {
    it('TikTok: id видео из разных форм ссылки', () => {
        expect(postUrlKey('https://www.tiktok.com/@hypecutsgg/video/7706712259585756417')).toBe('tt:7706712259585756417');
        expect(postUrlKey('https://www.tiktok.com/@hypecutsgg/video/7706712259585756417?is_from_webapp=1')).toBe('tt:7706712259585756417');
    });

    it('Instagram: reel / reels / p дают один ключ', () => {
        expect(postUrlKey('https://www.instagram.com/reel/DflQBxeBg72/')).toBe('ig:DflQBxeBg72');
        expect(postUrlKey('https://www.instagram.com/reels/DflQBxeBg72')).toBe('ig:DflQBxeBg72');
        expect(postUrlKey('https://instagram.com/p/DflQBxeBg72/?igsh=x')).toBe('ig:DflQBxeBg72');
    });

    it('YouTube: watch / shorts / youtu.be', () => {
        expect(postUrlKey('https://www.youtube.com/watch?v=CItR0NGC3LI')).toBe('yt:CItR0NGC3LI');
        expect(postUrlKey('https://youtube.com/shorts/CItR0NGC3LI')).toBe('yt:CItR0NGC3LI');
        expect(postUrlKey('https://youtu.be/CItR0NGC3LI')).toBe('yt:CItR0NGC3LI');
    });

    it('ссылка на ПРОФИЛЬ TikTok не совпадает ни с одним видео (баг 12.11)', () => {
        expect(postUrlKey('https://www.tiktok.com/@hypecutsgg')).toBe('https://www.tiktok.com/@hypecutsgg');
    });

    it('пусто → null', () => {
        expect(postUrlKey(null)).toBeNull();
        expect(postUrlKey('')).toBeNull();
    });
});
