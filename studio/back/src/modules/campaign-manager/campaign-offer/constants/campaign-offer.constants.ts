/** Отсев до агента: сколько бюджета должно остаться и сколько кампаний показывать агенту за раз. */
export const OFFER_MIN_BUDGET_LEFT_CENTS = 30_000;
export const OFFER_MAX_SPENT_PERCENT = 90;
export const OFFER_MAX_PER_SCAN = 12;
/** Авто-подключение: только «монтаж из футажа» и только при такой оценке агента. */
export const OFFER_AUTO_MIN_SCORE = 60;

/** Наши площадки (в CR — строчными). */
export const OUR_PLATFORMS = ['tiktok', 'instagram', 'youtube'];

export const OFFER_DECISION_SCHEMA = {
    type: 'object',
    properties: {
        offers: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    id: { type: 'number' },
                    fit: { type: 'boolean' },
                    kind: { type: 'string', enum: ['footage', 'streamer', 'other'] },
                    score: { type: 'number', minimum: 0, maximum: 100 },
                    reasonRu: { type: 'string' },
                    config: {
                        type: ['object', 'null'],
                        properties: {
                            title: { type: 'string' },
                            game: { type: ['string', 'null'] },
                            header: { type: ['string', 'null'] },
                            tagline: { type: 'string' },
                            cta: { type: ['array', 'null'], items: { type: 'string' } },
                            minSec: { type: 'number' },
                            maxSec: { type: 'number' },
                            rules: { type: 'array', items: { type: 'string' } },
                            keywords: { type: 'array', items: { type: 'string' } },
                            platforms: { type: 'array', items: { type: 'string', enum: ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'] } },
                        },
                        required: ['title', 'game', 'header', 'tagline', 'cta', 'minSec', 'maxSec', 'rules', 'keywords', 'platforms'],
                    },
                },
                required: ['id', 'fit', 'kind', 'score', 'reasonRu', 'config'],
            },
        },
    },
    required: ['offers'],
};
