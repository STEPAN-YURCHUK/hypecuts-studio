import { ScoutTargetKindEnum } from '../enums/scout-target-kind.enum';
import { ScoutTargetPlatformEnum } from '../enums/scout-target-platform.enum';

export interface IScoutTargetAttrs {
    kind: ScoutTargetKindEnum;
    platform: ScoutTargetPlatformEnum;
    youtubeHandle: string | null;
    title: string;
    twitchLogin: string | null;
    twitchGame: string | null;
    gameFilter: string[];
    label: string | null;
    minViews: number;
    languages: string[];
    cam: string | null;
    delogo: string | null;
    imageUrl: string | null;
    active: boolean;
    notes: string | null;
    designId?: number | null;
}
