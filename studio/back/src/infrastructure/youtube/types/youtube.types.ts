export type YoutubeChannel = {
    /** @handle без @ */
    handle: string;
    name: string;
    imageUrl: string | null;
    followers: number;
};

/** Прошедший эфир (или обычное видео) канала. */
export type YoutubeStream = {
    id: string;
    title: string;
    lengthSeconds: number;
    createdAt: string;
    /** stream — прошедший эфир (есть повтор чата), video — обычное загруженное видео. */
    kind: 'stream' | 'video';
    viewCount: number;
    /** «Самые пересматриваемые» отрезки (есть не у всех видео): start, длина, 0–1. */
    heatmap: { start: number; length: number; value: number }[];
};
