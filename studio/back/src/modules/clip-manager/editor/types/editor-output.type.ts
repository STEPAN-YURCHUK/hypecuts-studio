export type EditorDecision = {
    decision: 'clip' | 'discard';
    reason: string;
    startSec: number;
    lengthSec: number;
    hook1: string;
    hook2: string;
    killTimes: number[];
    caption: string;
    youtubeTitle: string;
    /** Пилюля режима на панели (WARZONE, DMZ, MULTIPLAYER, RESURGENCE…). Не передан — оставляем как был. */
    game?: string;
    /** Новый кроп вебки "w:h:x:y" (кадр 1920x1080) — только по просьбе модератора. */
    cam?: string;
};

export type EditorParamsFix = Partial<Pick<EditorDecision, 'startSec' | 'lengthSec' | 'hook1' | 'hook2' | 'killTimes'>>;

export type EditorCheck = {
    ok: boolean;
    issues: string[];
    fix: EditorParamsFix | null;
};
