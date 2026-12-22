export const ANALYST_SCHEMA = {
    type: 'object',
    properties: {
        summary: { type: 'string', description: 'Russian, 2-5 sentences: what the data says right now' },
        proposals: {
            type: 'array',
            maxItems: 3,
            items: {
                type: 'object',
                properties: {
                    title: { type: 'string' },
                    text: { type: 'string' },
                    evidence: { type: 'string', description: 'clip ids and numbers used' },
                    playbookPatch: {
                        type: 'object',
                        properties: {
                            editor_rules: { type: 'array', items: { type: 'string' } },
                            scout_rules: { type: 'array', items: { type: 'string' } },
                            publish_slots: { type: 'array', items: { type: 'string' } },
                            platform_rules: {
                                type: 'object',
                                description: 'Per-platform caps the planner ENFORCES. Only the platforms you change; {} for a platform removes its rule.',
                                properties: Object.fromEntries(
                                    ['TIKTOK', 'INSTAGRAM', 'YOUTUBE'].map((p) => [
                                        p,
                                        {
                                            type: 'object',
                                            properties: {
                                                maxPerDay: { type: 'integer', minimum: 0, maximum: 10, description: 'max posts per Kyiv day; 0 = pause' },
                                                slots: { type: 'array', items: { type: 'string' }, description: 'only these "HH:MM" Kyiv slots' },
                                                excludeStreamers: { type: 'array', items: { type: 'string' } },
                                                allowCampaigns: { type: 'boolean' },
                                            },
                                        },
                                    ]),
                                ),
                            },
                            notes: { type: 'string', description: 'observation only — NOTHING enforces it' },
                        },
                    },
                },
                required: ['title', 'text', 'evidence', 'playbookPatch'],
            },
        },
    },
    required: ['summary', 'proposals'],
};

/** Кнопки идей в Telegram: `idea:approve:12`. */
export const IDEA_CALLBACK_RE = /^idea:(approve|reject):(\d+)$/;
