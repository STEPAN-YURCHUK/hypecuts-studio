/** Куда Studio кладёт свои рендеры, относительно HYPECUTS_HOME. Старые ручные клипы не трогаем. */
export const CLIP_OUTPUT_DIR = 'клипы/studio';

/** Ссылка на канал стримера под ником на панели, если в запросе не передали свою. */
export const STREAMER_URL_DEFAULTS: Record<string, string> = {
    JoeWo: 'twitch.tv/joewo',
    DiazBiffle: 'youtube.com/@diazbiffle',
};

/** Кнопки модерации в Telegram: `clip:approve:12`. */
export const CLIP_CALLBACK = {
    APPROVE: 'clip:approve',
    REJECT: 'clip:reject',
} as const;

/** Маркер в тексте запроса комментария — по нему находим клип в ответе. */
export const CLIP_REJECT_PROMPT_RE = /Клип #(\d+): что исправить/;
