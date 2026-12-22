import { PlatformRules } from 'src/modules/analytics-manager/playbook/types/platform-rules.type';

export type PlatformDrop = { platform: string; reason: string };

export type ApplyPlatformRulesParams = {
    platforms: string[];
    streamer: string | null;
    isCampaign: boolean;
    /** Слот "HH:MM" по Киеву. */
    slotTime: string;
    /** Сколько постов уже стоит на площадке в день этого слота (без этого клипа). */
    dayCount: Partial<Record<string, number>>;
    rules: PlatformRules;
};

/**
 * Какие площадки клипа разрешены в этот слот правилами playbook. Чистая функция.
 * Возвращает оставшиеся площадки и причины, почему остальные отпали.
 */
export const applyPlatformRules = (p: ApplyPlatformRulesParams): { platforms: string[]; dropped: PlatformDrop[] } => {
    const platforms: string[] = [];
    const dropped: PlatformDrop[] = [];
    for (const platform of p.platforms) {
        const rule = p.rules[platform as keyof PlatformRules];
        const reason = !rule
            ? null
            : rule.allowCampaigns === false && p.isCampaign
              ? 'кампании не идут'
              : p.streamer && rule.excludeStreamers?.some((s) => s.toLowerCase() === p.streamer.toLowerCase())
                ? `без ${p.streamer}`
                : rule.slots?.length && !rule.slots.includes(p.slotTime)
                  ? `только слоты ${rule.slots.join(', ')}`
                  : rule.maxPerDay != null && (p.dayCount[platform] || 0) >= rule.maxPerDay
                    ? `лимит ${rule.maxPerDay} в день`
                    : null;
        if (reason) dropped.push({ platform, reason });
        else platforms.push(platform);
    }
    return { platforms, dropped };
};
