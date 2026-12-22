/** Правило одной площадки из playbook (`platform_rules`). Пустое поле — без ограничения. */
export type PlatformRule = {
    /** Максимум постов на площадке в календарный день (Киев). */
    maxPerDay?: number;
    /** Только эти слоты "HH:MM" (Киев) для площадки. */
    slots?: string[];
    /** Клипы этих стримеров на площадку не идут. */
    excludeStreamers?: string[];
    /** false — клипы кампаний на площадку не идут. */
    allowCampaigns?: boolean;
};

/** Правила по площадкам: { TIKTOK: {...}, YOUTUBE: {...}, INSTAGRAM: {...} }. */
export type PlatformRules = Partial<Record<'TIKTOK' | 'INSTAGRAM' | 'YOUTUBE', PlatformRule>>;
