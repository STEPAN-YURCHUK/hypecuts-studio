export type ClipParams = { startSec: number; lengthSec: number; hook1: string; hook2: string; killTimes: number[] };

/**
 * Агент может промахнуться мимо окна или длины — режем в допустимые границы, а не падаем.
 * Клип стримера 15–60 с, кампании от 7 с; клип целиком внутри окна; киллы — только внутри итогового клипа.
 */
export const clampToWindow = (window: { windowStart: number; windowLength: number; isCampaign: boolean }, p: Partial<ClipParams>): ClipParams => {
    const windowEnd = window.windowStart + window.windowLength;
    const wanted = Math.min(60, Math.max(window.isCampaign ? 7 : 12, Number(p.lengthSec) || 25));
    const startSec = Math.min(Math.max(window.windowStart, Number(p.startSec) || window.windowStart), Math.max(window.windowStart, windowEnd - wanted));
    const lengthSec = Math.round(Math.min(wanted, windowEnd - startSec) * 10) / 10;
    return {
        startSec: Math.round(startSec * 10) / 10,
        lengthSec,
        hook1: String(p.hook1 || '').slice(0, 40),
        hook2: String(p.hook2 || '').slice(0, 60),
        killTimes: (p.killTimes || []).filter((t) => t >= 0 && t <= lengthSec).map((t) => Math.round(t * 10) / 10),
    };
};
