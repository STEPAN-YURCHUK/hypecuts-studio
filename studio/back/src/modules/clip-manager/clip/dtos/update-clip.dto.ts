import { IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

/** Правка на модерации. Новый хук = перерендер (хук вшит в видео); подпись/заголовок — без перерендера. */
export class UpdateClipDto {
    @IsOptional()
    @IsInt({ message: 'is_int' })
    designId?: number;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(40, { message: 'max_length' })
    hook1?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(60, { message: 'max_length' })
    hook2?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(2000, { message: 'max_length' })
    caption?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(100, { message: 'max_length' })
    youtubeTitle?: string;
}
