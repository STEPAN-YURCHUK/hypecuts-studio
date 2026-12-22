import { ClipTemplateEnum } from '../enums/clip-template.enum';

export type CreateClipInput = {
    template: ClipTemplateEnum;
    sourcePath: string;
    streamer: string;
    streamerUrl?: string;
    platformPill?: string;
    game: string;
    startSec: number;
    lengthSec: number;
    hook1: string;
    hook2: string;
    killTimes: number[];
    sections?: { at: number; label: string }[];
    campaignKey?: string;
    caption?: string;
    youtubeTitle?: string;
};
