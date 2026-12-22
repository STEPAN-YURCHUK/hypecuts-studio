import { CrSubmitStatusEnum } from '../enums/cr-submit-status.enum';
import { PostPlatformEnum } from '../enums/post-platform.enum';
import { PostStatusEnum } from '../enums/post-status.enum';

export interface IPostAttrs {
    clipId: number;
    platform: PostPlatformEnum;
    channelId: string;
    scheduledAt: Date;
    idempotencyKey: string;
    status?: PostStatusEnum;
    postedAt?: Date | null;
    postyPostId?: string | null;
    postyCreatedAt?: Date | null;
    url?: string | null;
    caption?: string | null;
    crCampaignId?: string | null;
    crSubmitStatus?: CrSubmitStatusEnum;
    crSubmittedAt?: Date | null;
    lastError?: string | null;
    meta?: Record<string, any>;
}
