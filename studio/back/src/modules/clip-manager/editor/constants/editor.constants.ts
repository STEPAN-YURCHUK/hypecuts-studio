/** Рабочие файлы Editor (анализ, листы кадров) относительно HYPECUTS_HOME. */
export const EDITOR_DIR = 'studio/.data/editor';

/** Окно по умолчанию, если кандидат не задал своё: целиком, но не больше 3 минут. */
export const EDITOR_DEFAULT_WINDOW_SEC = 180;

/** Сколько раз Editor сам переделывает клип по итогам QA до показа человеку. */
export const EDITOR_MAX_AUTO_FIXES = 1;

/** Автопроверка может сдвинуть окно не больше чем на столько секунд (срезать чёрный кадр, не дорезанное слово). */
export const EDITOR_AUTO_FIX_MAX_SHIFT_SEC = 4;

/** Утверждённые хуки — эталон стиля для промпта. */
export const HOOK_EXAMPLES = [
    'RELOAD PLEASE / JOEWO BEGS HIS TEAM',
    "I'M SO DEAD... / there's a player right above him",
    'TRUST ME / he said he won\'t shoot...',
];

export const DECISION_SCHEMA = {
    type: 'object',
    properties: {
        decision: { type: 'string', enum: ['clip', 'discard'] },
        reason: { type: 'string', description: 'Why this moment (or why discarded), IN RUSSIAN. Shown to the moderator.' },
        startSec: { type: 'number', description: 'Clip start, SOURCE seconds' },
        lengthSec: { type: 'number' },
        hook1: { type: 'string' },
        hook2: { type: 'string' },
        killTimes: { type: 'array', items: { type: 'number' }, description: 'Seconds relative to clip start' },
        caption: { type: 'string' },
        youtubeTitle: { type: 'string' },
        game: {
            type: 'string',
            description: 'Game-mode pill on the panel, 1–2 words UPPERCASE: WARZONE, DMZ, MULTIPLAYER, RESURGENCE, ZOMBIES, GTA VI… Change it when the footage or the moderator says so.',
        },
        cam: {
            type: 'string',
            description:
                'Webcam crop "w:h:x:y" in the 1920x1080 source frame (see the cam sheet). Set ONLY when the moderator asks to change the webcam crop/zoom/position; omit otherwise. Slot aspect ≈ 2.1:1 (534x254) — the render trims to it around the centre.',
        },
    },
    required: ['decision', 'reason', 'startSec', 'lengthSec', 'hook1', 'hook2', 'killTimes', 'caption', 'youtubeTitle'],
};

export const CHECK_SCHEMA = {
    type: 'object',
    properties: {
        ok: { type: 'boolean' },
        issues: { type: 'array', items: { type: 'string' }, description: 'Problems found, IN RUSSIAN (shown to the moderator).' },
        fix: {
            type: ['object', 'null'],
            properties: {
                startSec: { type: 'number' },
                lengthSec: { type: 'number' },
                hook1: { type: 'string' },
                hook2: { type: 'string' },
                killTimes: { type: 'array', items: { type: 'number' } },
            },
        },
    },
    required: ['ok', 'issues', 'fix'],
};
