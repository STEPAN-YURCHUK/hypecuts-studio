/** Ключ поста по ссылке: id видео TikTok/YouTube или shortcode Instagram — URL бывают в разных формах. */
export const postUrlKey = (url: string | null | undefined): string | null => {
    if (!url) return null;
    const tiktok = /tiktok\.com\/.*\/video\/(\d+)/.exec(url)?.[1];
    if (tiktok) return `tt:${tiktok}`;
    const ig = /instagram\.com\/(?:reel|reels|p)\/([\w-]+)/.exec(url)?.[1];
    if (ig) return `ig:${ig}`;
    const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url)?.[1];
    if (yt) return `yt:${yt}`;
    return url;
};
