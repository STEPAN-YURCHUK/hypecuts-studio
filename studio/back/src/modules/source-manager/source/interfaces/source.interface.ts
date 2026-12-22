import { SourceKindEnum } from '../enums/source-kind.enum';
import { SourcePlatformEnum } from '../enums/source-platform.enum';
import { SourceStatusEnum } from '../enums/source-status.enum';

export interface ISourceAttrs {
    streamer: string;
    platform: SourcePlatformEnum;
    kind: SourceKindEnum;
    externalId?: string | null;
    url?: string | null;
    title?: string | null;
    localPath?: string | null;
    durationSec?: number | null;
    recordedAt?: Date | null;
    status?: SourceStatusEnum;
    meta?: Record<string, any>;
}
