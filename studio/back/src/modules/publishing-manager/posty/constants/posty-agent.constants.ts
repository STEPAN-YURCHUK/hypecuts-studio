/** JSON-схемы ответов агента publisher (--json-schema). */
export const UPLOAD_LINK_SCHEMA = {
    type: 'object',
    properties: { uploadLinkId: { type: 'string' }, url: { type: 'string' } },
    required: ['uploadLinkId', 'url'],
};

export const CREATE_POSTS_SCHEMA = {
    type: 'object',
    properties: {
        mediaPath: { type: 'string' },
        results: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    ref: { type: 'integer' },
                    postyPostId: { type: ['string', 'null'] },
                    error: { type: ['string', 'null'] },
                },
                required: ['ref', 'postyPostId', 'error'],
            },
        },
    },
    required: ['mediaPath', 'results'],
};

export const LIST_POSTS_SCHEMA = {
    type: 'object',
    properties: {
        posts: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    postId: { type: 'string' },
                    state: { type: 'string', enum: ['QUEUE', 'PUBLISHED', 'ERROR', 'DRAFT'] },
                    releaseUrl: { type: ['string', 'null'] },
                    publishAtUtc: { type: 'string' },
                    error: { type: ['string', 'null'] },
                },
                required: ['postId', 'state', 'releaseUrl', 'publishAtUtc', 'error'],
            },
        },
    },
    required: ['posts'],
};

export const MEDIA_PLACEHOLDER = '__MEDIA_PATH__';

/** Ссылка на загрузку живёт 120 мин; повторно используем, только если осталось с запасом. */
export const UPLOAD_LINK_REUSE_MS = 90 * 60 * 1000;
