export type CampaignScene = {
    src: string;
    start: number;
    len: number;
    bottomSrc: string | null;
    bottomStart: number | null;
    callout: string;
};

export type CampaignDecision = {
    hook1: string;
    hook2: string;
    scenes: CampaignScene[];
    caption: string;
    reason: string;
};
