import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipTemplateEnum } from '../enums/clip-template.enum';

export interface IClipAttrs {
    sourceId?: number | null;
    template: ClipTemplateEnum;
    campaignKey?: string | null;
    streamer?: string | null;
    game?: string | null;
    designId?: number | null;
    startSec?: number | null;
    lengthSec?: number | null;
    hook1?: string | null;
    hook2?: string | null;
    killTimes?: number[];
    caption?: string | null;
    youtubeTitle?: string | null;
    filePath?: string | null;
    status?: ClipStatusEnum;
    reviewComment?: string | null;
    revision?: number;
    agentNotes?: string | null;
    meta?: Record<string, any>;
}
