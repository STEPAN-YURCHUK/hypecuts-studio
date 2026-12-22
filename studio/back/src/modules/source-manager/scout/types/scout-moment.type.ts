/** Кандидат-момент из скана: пик чата или клип зрителей, привязанный к VOD. */
export type ScoutMoment = {
    id: string;
    /** Источник Scout, из которого момент (стример или игра). */
    targetId?: number;
    streamer: string;
    /** Логин Twitch — ссылка под ником и папка загрузки. */
    streamerLogin?: string;
    /** Клип Twitch (игра): если VOD недоступен, качаем сам клип. */
    clipSlug?: string;
    /** Момент с YouTube-эфира (vodId = yt-<id>). */
    youtube?: boolean;
    vodId: string;
    vodTitle: string;
    vodCreatedAt: string;
    game: string | null;
    /** Окно, которое скачаем (секунды VOD). */
    windowStart: number;
    windowLength: number;
    /** Где сам пик/клип, секунды VOD. */
    at: number;
    signal: 'chat' | 'clip' | 'link' | 'game_clip' | 'replay' | 'comments';
    /** Пик чата: во сколько раз активнее медианы; клип: просмотры. */
    score: number;
    detail: string;
    samples: string[];
};

export type ScoutPick = {
    momentId: string;
    /** Пилюля игры на клипе: WARZONE / DMZ / GTA VI … */
    game: string;
    idea: string;
    reason: string;
    /** Заполняется после скачивания. */
    sourcePath?: string;
    clipId?: number;
    error?: string;
    /** Где сейчас: скачивает окно / ищет вебку / клип заведён / упал. */
    stage?: 'downloading' | 'cam' | 'done' | 'failed';
    stageAt?: string;
};
