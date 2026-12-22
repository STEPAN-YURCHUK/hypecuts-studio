import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Кандидат для Editor: исходник + (необязательно) окно и подсказка. Момент, хук и подпись Editor выберет сам. */
export class CreateCandidateDto {
    /** Относительно HYPECUTS_HOME: `исходники/joewo/fresh/w_8490.ts`. */
    @IsString({ message: 'is_string' })
    sourcePath: string;

    @IsString({ message: 'is_string' })
    streamer: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    streamerUrl?: string;

    /** WARZONE | DMZ */
    @IsString({ message: 'is_string' })
    game: string;

    @IsOptional()
    @IsNumber({}, { message: 'is_number' })
    @Min(0, { message: 'min' })
    windowStart?: number;

    @IsOptional()
    @IsNumber({}, { message: 'is_number' })
    @Min(10, { message: 'min' })
    @Max(600, { message: 'max' })
    windowLength?: number;

    /** Подсказка человека: «он там кричит reload please». */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(500, { message: 'max_length' })
    idea?: string;

    @IsOptional()
    @IsString({ message: 'is_string' })
    campaignKey?: string;
}
