import { CrSubmitStatusEnum } from '../enums/cr-submit-status.enum';
import { IPostAttrs } from '../interfaces/post.interface';

export type CrTransitionData = {
    from: CrSubmitStatusEnum[];
    to: CrSubmitStatusEnum;
    patch?: Partial<IPostAttrs>;
};
