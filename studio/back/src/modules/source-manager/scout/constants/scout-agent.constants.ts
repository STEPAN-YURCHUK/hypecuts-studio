export const SCOUT_DECISION_SCHEMA = {
    type: 'object',
    properties: {
        picks: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    momentId: { type: 'string' },
                    game: { type: 'string', description: 'WARZONE or DMZ for Call of Duty; for other games copy the moment label' },
                    idea: { type: 'string' },
                    reason: { type: 'string' },
                },
                required: ['momentId', 'game', 'idea', 'reason'],
            },
        },
        skipped: {
            type: 'array',
            items: {
                type: 'object',
                properties: { momentId: { type: 'string' }, reason: { type: 'string' } },
                required: ['momentId', 'reason'],
            },
        },
    },
    required: ['picks', 'skipped'],
};
