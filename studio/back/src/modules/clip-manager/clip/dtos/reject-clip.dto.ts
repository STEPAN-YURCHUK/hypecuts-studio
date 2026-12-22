import { IsString, MaxLength, MinLength } from 'class-validator';

export class RejectClipDto {
    /** Обязателен: Editor переделывает по нему. */
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(2000, { message: 'max_length' })
    comment: string;
}
