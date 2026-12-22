export type RenderResult = {
    outPath: string;
    durationSec: number;
    renderMs: number;
    /** Последние строки вывода скрипта: `ok <out> N words`. */
    log: string;
};
