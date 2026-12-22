/** Аргументы утверждённого шаблона `_work/clip_v3.py`. Пути — относительно HYPECUTS_HOME. */
export type RenderStreamerClipParams = {
    sourcePath: string;
    startSec: number;
    lengthSec: number;
    hook1: string;
    hook2: string;
    /** Секунды от начала клипа. */
    killTimes: number[];
    game: string;
    streamer: string;
    streamerUrl: string;
    /** Пилюля площадки (по умолчанию TWITCH). */
    platformPill?: string;
    /** Вебка "w:h:x:y" (1920x1080); без неё — эталон JoeWo. */
    cam?: string | null;
    /** Затирка вшитых субтитров "x:y:w:h" или "none"; без неё — эталон JoeWo. */
    delogo?: string | null;
    outPath: string;
};
