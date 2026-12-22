/** Кампании живут в базе (campaign-manager); здесь — только схема ответа Editor для монтажа. */
export const CAMPAIGN_SPEC_SCHEMA = {
    type: 'object',
    properties: {
        hook1: { type: 'string', description: 'max ~22 chars, UPPERCASE' },
        hook2: { type: 'string', description: 'max ~32 chars' },
        scenes: {
            type: 'array',
            minItems: 2,
            maxItems: 7,
            items: {
                type: 'object',
                properties: {
                    src: { type: 'string', description: 'file path exactly as listed (single layout / TOP in split)' },
                    start: { type: 'number' },
                    len: { type: 'number' },
                    bottomSrc: { type: ['string', 'null'], description: 'split layout only: EVIL file path' },
                    bottomStart: { type: ['number', 'null'] },
                    callout: { type: 'string', description: 'short on-screen caption for this scene, <= 32 chars' },
                },
                required: ['src', 'start', 'len', 'bottomSrc', 'bottomStart', 'callout'],
            },
        },
        caption: { type: 'string' },
        reason: { type: 'string', description: 'Russian: idea of the clip, shown to the moderator' },
    },
    required: ['hook1', 'hook2', 'scenes', 'caption', 'reason'],
};
