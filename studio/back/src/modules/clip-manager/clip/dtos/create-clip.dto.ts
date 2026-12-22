import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { ClipTemplateEnum } from '../enums/clip-template.enum';

class ClipSectionDto {
    @IsNumber({}, { message: 'is_number' })
    @Min(0, { message: 'min' })
    at: number;

    @IsString({ message: 'is_string' })
    @MaxLength(40, { message: 'max_length' })
    label: string;
}

export class CreateClipDto {
    @IsEnum(ClipTemplateEnum, { message: 'is_enum' })
    template: ClipTemplateEnum;

    /** Относительно HYPECUTS_HOME: `исходники/joewo/fresh/w_6650.ts`. */
    @IsString({ message: 'is_string' })
    sourcePath: string;

    @IsString({ message: 'is_string' })
    streamer: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    streamerUrl?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    platformPill?: string;

    @IsString({ message: 'is_string' })
    game: string;

    @IsNumber({}, { message: 'is_number' })
    @Min(0, { message: 'min' })
    startSec: number;

    /** Правило ТЗ: клип 15–60 с (HTG — от 7 с, но это кампании, не шаблон стримера). */
    @IsNumber({}, { message: 'is_number' })
    @Min(7, { message: 'min' })
    @Max(90, { message: 'max' })
    lengthSec: number;

    @IsString({ message: 'is_string' })
    @MaxLength(40, { message: 'max_length' })
    hook1: string;

    @IsString({ message: 'is_string' })
    @MaxLength(60, { message: 'max_length' })
    hook2: string;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsNumber({}, { each: true, message: 'is_number' })
    @ArrayMaxSize(30, { message: 'array_max_size' })
    killTimes?: number[];

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @ValidateNested({ each: true })
    @Type(() => ClipSectionDto)
    sections?: ClipSectionDto[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    campaignKey?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    caption?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(100, { message: 'max_length' })
    youtubeTitle?: string;
}
