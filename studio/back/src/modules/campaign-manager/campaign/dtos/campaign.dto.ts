import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsIn,
    IsInt,
    IsNumber,
    IsObject,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';

class CampaignSourcesDto {
    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    files?: string[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    dir?: string;
}

/** Создание кампании. В обновлении все поля необязательны (UpdateCampaignDto). */
export class CreateCampaignDto {
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(120, { message: 'max_length' })
    title: string;

    /** Ключ (WARZONE_S1); без него — из названия. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(40, { message: 'max_length' })
    key?: string;

    /** Ссылка на кампанию в Content Rewards или её uuid. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    crCampaign?: string;

    @IsOptional()
    @IsBoolean({ message: 'is_boolean' })
    active?: boolean;

    @IsArray({ message: 'is_array' })
    @ArrayMinSize(1, { message: 'array_min_size' })
    @IsIn(['TIKTOK', 'INSTAGRAM', 'YOUTUBE'], { each: true, message: 'is_in' })
    platforms: string[];

    /** { TIKTOK: { cpmCents, minPayoutCents } } */
    @IsOptional()
    @IsObject({ message: 'is_object' })
    rates?: Record<string, { cpmCents: number; minPayoutCents: number }>;

    @IsIn(['single', 'split'], { message: 'is_in' })
    layout: 'single' | 'split';

    @ValidateNested()
    @Type(() => CampaignSourcesDto)
    sources: CampaignSourcesDto;

    @IsOptional()
    @IsNumber({}, { message: 'is_number' })
    @Min(0.1, { message: 'min' })
    @Max(2, { message: 'max' })
    overviewFps?: number;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(20, { message: 'max_length' })
    game?: string | null;

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(60, { message: 'max_length' })
    header?: string | null;

    @IsString({ message: 'is_string' })
    @MaxLength(40, { message: 'max_length' })
    tagline: string;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @ArrayMinSize(2, { message: 'array_min_size' })
    @ArrayMaxSize(2, { message: 'array_max_size' })
    @IsString({ each: true, message: 'is_string' })
    labels?: [string, string] | null;

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @ArrayMaxSize(2, { message: 'array_max_size' })
    @IsString({ each: true, message: 'is_string' })
    cta?: [string, string] | null;

    @IsInt({ message: 'is_int' })
    @Min(7, { message: 'min' })
    @Max(60, { message: 'max' })
    minSec: number;

    @IsInt({ message: 'is_int' })
    @Min(7, { message: 'min' })
    @Max(90, { message: 'max' })
    maxSec: number;

    @IsInt({ message: 'is_int' })
    @Min(0, { message: 'min' })
    @Max(10, { message: 'max' })
    stock: number;

    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    rules: string[];

    @IsOptional()
    @IsArray({ message: 'is_array' })
    @IsString({ each: true, message: 'is_string' })
    keywords?: string[];

    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(2000, { message: 'max_length' })
    notes?: string | null;
}

export class UpdateCampaignDto implements Partial<CreateCampaignDto> {
    @IsOptional() @IsString({ message: 'is_string' }) @MinLength(2, { message: 'min_length' }) title?: string;
    @IsOptional() @IsString({ message: 'is_string' }) crCampaign?: string;
    @IsOptional() @IsBoolean({ message: 'is_boolean' }) active?: boolean;
    @IsOptional() @IsArray({ message: 'is_array' }) @ArrayMinSize(1, { message: 'array_min_size' }) @IsIn(['TIKTOK', 'INSTAGRAM', 'YOUTUBE'], { each: true, message: 'is_in' }) platforms?: string[];
    @IsOptional() @IsObject({ message: 'is_object' }) rates?: Record<string, { cpmCents: number; minPayoutCents: number }>;
    @IsOptional() @IsIn(['single', 'split'], { message: 'is_in' }) layout?: 'single' | 'split';
    @IsOptional() @ValidateNested() @Type(() => CampaignSourcesDto) sources?: CampaignSourcesDto;
    @IsOptional() @IsNumber({}, { message: 'is_number' }) @Min(0.1, { message: 'min' }) @Max(2, { message: 'max' }) overviewFps?: number;
    @IsOptional() @IsString({ message: 'is_string' }) game?: string | null;
    @IsOptional() @IsString({ message: 'is_string' }) header?: string | null;
    @IsOptional() @IsString({ message: 'is_string' }) tagline?: string;
    @IsOptional() @IsArray({ message: 'is_array' }) labels?: [string, string] | null;
    @IsOptional() @IsArray({ message: 'is_array' }) cta?: [string, string] | null;
    @IsOptional() @IsInt({ message: 'is_int' }) @Min(7, { message: 'min' }) @Max(60, { message: 'max' }) minSec?: number;
    @IsOptional() @IsInt({ message: 'is_int' }) @Min(7, { message: 'min' }) @Max(90, { message: 'max' }) maxSec?: number;
    @IsOptional() @IsInt({ message: 'is_int' }) @Min(0, { message: 'min' }) @Max(10, { message: 'max' }) stock?: number;
    @IsOptional() @IsArray({ message: 'is_array' }) @IsString({ each: true, message: 'is_string' }) rules?: string[];
    @IsOptional() @IsArray({ message: 'is_array' }) @IsString({ each: true, message: 'is_string' }) keywords?: string[];
    @IsOptional() @IsString({ message: 'is_string' }) notes?: string | null;
}
