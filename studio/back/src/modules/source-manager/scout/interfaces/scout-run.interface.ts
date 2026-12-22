import { ScoutRunStatusEnum } from '../enums/scout-run-status.enum';
import { ScoutMoment, ScoutPick } from '../types/scout-moment.type';
import { ScoutRunParams } from '../types/scout-run-params.type';

export interface IScoutRunAttrs {
    trigger: 'cron' | 'manual';
    status?: ScoutRunStatusEnum;
    params?: ScoutRunParams;
    needed?: number;
    moments?: ScoutMoment[];
    picks?: ScoutPick[];
    agentRunId?: number | null;
    error?: string | null;
    finishedAt?: Date | null;
}
