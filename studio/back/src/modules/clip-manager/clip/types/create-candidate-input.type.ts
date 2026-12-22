export type CreateCandidateInput = {
    sourcePath: string;
    streamer: string;
    streamerUrl?: string;
    game: string;
    windowStart?: number;
    windowLength?: number;
    idea?: string;
    campaignKey?: string;
    /** Источник уже заведён (окно Scout) — не создавать LOCAL-дубль. */
    sourceId?: number;
    /** Только эти площадки (перемонтаж после ограничения на одной). */
    platforms?: string[];
    /** Клип, который перемонтируем (Guardian). */
    reeditOf?: number;
    /** Вебка/затирка для шаблона (Scout: из настроек источника или найденная по лицу). */
    layout?: { cam: string | null; delogo: string | null };
    /** Источник Scout (стример/игра) — для статистики на странице «Источники». */
    scoutTargetId?: number;
    /** Пилюля площадки на панели (TWITCH по умолчанию, YOUTUBE для YouTube-стримеров). */
    platformPill?: string;
    /** Дизайн оболочки (Scout выбирает по источнику и наличию вебки). */
    designId?: number | null;
    /** Где в эфире начинается файл окна (сек) — чтобы Editor понимал таймкоды эфира в подсказке («3:18:05»). */
    vodOffsetSec?: number;
    /** Секунда ФАЙЛА, где Scout увидел момент (пик чата / клип зрителей). */
    momentAtSec?: number;
};
