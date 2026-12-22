import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipSortEnum } from '../enums/clip-sort.enum';

export type FindAllClipsData = {
    statuses?: ClipStatusEnum[];
    limit: number;
    offset: number;
    sort?: ClipSortEnum;
};
