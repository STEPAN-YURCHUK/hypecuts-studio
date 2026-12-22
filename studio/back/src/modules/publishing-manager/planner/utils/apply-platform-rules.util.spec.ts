import { applyPlatformRules } from './apply-platform-rules.util';

const base = { platforms: ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'], streamer: 'Swagg', isCampaign: false, slotTime: '10:05', dayCount: {} };

describe('applyPlatformRules', () => {
    it('без правил — все площадки', () => {
        expect(applyPlatformRules({ ...base, rules: {} }).platforms).toEqual(['TIKTOK', 'INSTAGRAM', 'YOUTUBE']);
    });

    it('исключённый стример и лимит дня', () => {
        const r = applyPlatformRules({
            ...base,
            dayCount: { TIKTOK: 3 },
            rules: { YOUTUBE: { excludeStreamers: ['swagg'] }, TIKTOK: { maxPerDay: 3 } },
        });
        expect(r.platforms).toEqual(['INSTAGRAM']);
        expect(r.dropped.map((d) => d.platform)).toEqual(['TIKTOK', 'YOUTUBE']);
    });

    it('слоты площадки и кампании', () => {
        const r = applyPlatformRules({
            ...base,
            streamer: null,
            isCampaign: true,
            rules: { TIKTOK: { slots: ['16:35'] }, INSTAGRAM: { allowCampaigns: false } },
        });
        expect(r.platforms).toEqual(['YOUTUBE']);
    });
});
