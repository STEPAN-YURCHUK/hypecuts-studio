export type TwitchVod = {
    id: string;
    title: string;
    lengthSeconds: number;
    createdAt: string;
    game: string | null;
};

export type TwitchClip = {
    slug: string;
    title: string;
    viewCount: number;
    durationSeconds: number;
    createdAt: string;
    vodId: string | null;
    vodOffsetSeconds: number | null;
    game: string | null;
    /** Есть у клипов категории (игры) — чей клип. */
    broadcasterLogin?: string;
    broadcasterName?: string;
};

export type TwitchUserInfo = {
    login: string;
    displayName: string;
    imageUrl: string | null;
    followers: number;
    lastGame: string | null;
    lastStreamAt: string | null;
    isLive: boolean;
};

export type TwitchGameInfo = {
    name: string;
    imageUrl: string | null;
    viewers: number;
};

export type TwitchChannel = {
    login: string;
    displayName: string;
    isLive: boolean;
    vods: TwitchVod[];
    clips: TwitchClip[];
};

/** Чат VOD по минутам: число сообщений и пара примеров (для агента — понять, ЧТО там было). */
export type TwitchChatMinute = {
    minute: number;
    count: number;
    samples: string[];
};
