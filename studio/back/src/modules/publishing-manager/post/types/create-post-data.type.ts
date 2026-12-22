import { CrSubmitStatusEnum } from '../enums/cr-submit-status.enum';
import { PostPlatformEnum } from '../enums/post-platform.enum';

export type CreatePostData = {
    clipId: number;
    platform: PostPlatformEnum;
    channelId: string;
    scheduledAt: Date;
    idempotencyKey: string;
    caption: string;
    crCampaignId: string | null;
    crSubmitStatus: CrSubmitStatusEnum;
    meta: Record<string, any>;
};
