import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ScoutTargetKindEnum } from '../enums/scout-target-kind.enum';
import { ScoutTargetPlatformEnum } from '../enums/scout-target-platform.enum';

const BOX = /^\d{1,4}:\d{1,4}:\d{1,4}:\d{1,4}$/;

/** Новый источник: стример (ссылка/логин Twitch) или игра (категория Twitch). */
export class CreateScoutTargetDto {
    @IsIn(Object.values(ScoutTargetKindEnum), { message: 'is_in' })
    kind: ScoutTargetKindEnum;

    /** Стример: где стримит (по умолчанию Twitch). */
    @IsOptional()
    @IsIn(Object.values(ScoutTargetPlatformEnum), { message: 'is_in' })
    platform?: ScoutTargetPlatformEnum;

    /** STREAMER: ссылка/ник Twitch или YouTube (@handle); GAME: точное имя категории Twitch. */
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(200, { message: 'max_length' })
    twitch: string;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @ArrayMaxSize(10, { message: 'array_max_size' })
    @IsString({ each: true, message: 'is_string' })
    gameFilter?: string[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(20, { message: 'max_length' })
    label?: string | null;

    @IsOptional()
    @IsInt({ message: 'is_int' })
    @Min(0, { message: 'min' })
    @Max(10_000_000, { message: 'max' })
    minViews?: number;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    languages?: string[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(2000, { message: 'max_length' })
    notes?: string | null;

    /** YouTube-канал Twitch-стримера (ссылка или @ник) — Scout ищет и там. Пусто — убрать; не передано при создании — найти самому. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(200, { message: 'max_length' })
    youtube?: string | null;
}

export class UpdateScoutTargetDto {
    /** Дизайн клипов источника; null — по умолчанию. */
    @IsOptional()
    @IsInt({ message: 'is_int' })
    designId?: number | null;

    @IsOptional()
    @IsBoolean({ message: 'is_boolean' })
    active?: boolean;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @ArrayMaxSize(10, { message: 'array_max_size' })
    @IsString({ each: true, message: 'is_string' })
    gameFilter?: string[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(20, { message: 'max_length' })
    label?: string | null;

    @IsOptional()
    @IsInt({ message: 'is_int' })
    @Min(0, { message: 'min' })
    @Max(10_000_000, { message: 'max' })
    minViews?: number;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    languages?: string[];

    /** "w:h:x:y" или null — искать вебку автоматически. */
    @IsOptional()
    @Matches(BOX, { message: 'matches' })
    cam?: string | null;

    @IsOptional()
    @Matches(BOX, { message: 'matches' })
    delogo?: string | null;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(2000, { message: 'max_length' })
    notes?: string | null;

    /** YouTube-канал Twitch-стримера (ссылка или @ник) — Scout ищет и там. Пусто — убрать; не передано при создании — найти самому. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(200, { message: 'max_length' })
    youtube?: string | null;
}
