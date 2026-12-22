import { PostPlatformEnum } from '../enums/post-platform.enum';

export const PUBLISH_TIMEZONE = 'Europe/Kiev';

/**
 * 5 видео в день — слоты по Киеву. Все дневные: клипы кампаний ночью не выходят,
 * поэтому кампаниям годится любой слот из списка.
 */
export const PUBLISH_SLOTS = ['10:05', '13:05', '16:35', '19:35', '22:05'];

/** Слот ближе этого к «сейчас» не берём: нужно успеть залить файл и создать посты. */
export const PUBLISH_MIN_LEAD_MS = 20 * 60 * 1000;

/**
 * Минимум между двумя постами (любые площадки, включая ручные): два ролика с разницей в 2 минуты
 * (11.11, #14 и #16) — второй получил 0 просмотров.
 */
export const PUBLISH_MIN_GAP_MS = 60 * 60 * 1000;

/** Сколько дней вперёд планировщик ищет свободный слот. */
export const PUBLISH_HORIZON_DAYS = 14;

/** id каналов в Posty (CLAUDE.md). */
export const POSTY_CHANNELS: Record<PostPlatformEnum, string> = {
    [PostPlatformEnum.TIKTOK]: 'YOUR_TIKTOK_CHANNEL_ID',
    [PostPlatformEnum.INSTAGRAM]: 'YOUR_INSTAGRAM_CHANNEL_ID',
    [PostPlatformEnum.YOUTUBE]: 'YOUR_YOUTUBE_CHANNEL_ID',
};

/** Кампании (площадки, uuid в Content Rewards) — в базе, страница «Кампании» (campaign-manager). */

/** Клипы стримеров — на все три площадки. */
export const STREAMER_PLATFORMS = [PostPlatformEnum.TIKTOK, PostPlatformEnum.INSTAGRAM, PostPlatformEnum.YOUTUBE];

/** Лимит Posty: ~19–20 записей за 5 минут. Держим запас. */
export const POSTY_RATE_LIMIT = { records: 15, windowMs: 5 * 60 * 1000 };
