/** Выход `_work/studio_analyze.py`; время — от начала ОКНА. */
export type EditorAnalysis = {
    duration: number;
    segments: { start: number; end: number; text: string }[];
    words: { start: number; end: number; word: string }[];
    loudness: number[];
    peaks: number[];
};
