/** Подсказки Scout из UI (все необязательны); у крона — пусто. */
export type ScoutRunParams = {
    /** Старое: имена стримеров. Новое — targetIds. */
    streamers?: string[];
    /** Только эти источники (стримеры/игры); пусто — все активные. */
    targetIds?: number[];
    periodDays?: number;
    /** Сколько кандидатов сделать; без него — сколько не хватает до запаса. */
    count?: number;
    idea?: string;
    /** Ссылка на клип/VOD Twitch — взять именно этот момент. */
    url?: string;
};
