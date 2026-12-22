/** Аргументы `_work/settings_clip.py` — клип настроек без геймплейной вебки. */
export type RenderSettingsClipParams = {
    sourcePath: string;
    startSec: number;
    lengthSec: number;
    hook1: string;
    hook2: string;
    /** [{ at: 3.5, label: 'CONTROLLER' }, ...] — подписи разделов. */
    sections: { at: number; label: string }[];
    streamer: string;
    streamerUrl: string;
    outPath: string;
};
