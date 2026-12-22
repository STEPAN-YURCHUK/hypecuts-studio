import { ClipTemplateEnum } from '../enums/clip-template.enum';

export type CreateClipData = {
    sourceId: number;
    template: ClipTemplateEnum;
    streamer: string;
    game: string;
    designId?: number | null;
    startSec: number | null;
    lengthSec: number | null;
    hook1: string | null;
    hook2: string | null;
    killTimes: number[];
    campaignKey: string | null;
    caption: string | null;
    youtubeTitle: string | null;
    meta: Record<string, any>;
};
