import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Подсказки для ручного запуска Scout. Всё необязательно. */
export class RunScoutDto {
    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    @ArrayMaxSize(10, { message: 'array_max_size' })
    streamers?: string[];

    /** Только эти источники (id со страницы «Источники»). */
    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsInt({ each: true, message: 'is_int' })
    @ArrayMaxSize(20, { message: 'array_max_size' })
    targetIds?: number[];

    /** Насколько старые VOD/клипы смотреть (по умолчанию 3 дня; больше 31 — клипы Twitch за всё время). */
    @IsOptional()
    @IsInt({ message: 'is_int' })
    @Min(1, { message: 'min' })
    @Max(365, { message: 'max' })
    periodDays?: number;

    /** Сколько кандидатов; без него — сколько не хватает до запаса 10 (не больше 5). */
    @IsOptional()
    @IsInt({ message: 'is_int' })
    @Min(1, { message: 'min' })
    @Max(15, { message: 'max' })
    count?: number;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(500, { message: 'max_length' })
    idea?: string;

    /** Клип Twitch или VOD с ?t= — взять именно этот момент. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(300, { message: 'max_length' })
    url?: string;
}
