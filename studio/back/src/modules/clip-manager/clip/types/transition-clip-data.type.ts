import { ClipStatusEnum } from '../enums/clip-status.enum';
import { IClipAttrs } from '../interfaces/clip.interface';

/** Смена статуса только из ожидаемых: повтор джобы или второе нажатие кнопки ничего не ломают. */
export type TransitionClipData = {
    from: ClipStatusEnum[];
    to: ClipStatusEnum;
    patch?: Partial<IClipAttrs>;
};
