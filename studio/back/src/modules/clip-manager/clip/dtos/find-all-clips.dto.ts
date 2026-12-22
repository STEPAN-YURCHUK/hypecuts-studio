import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ClipStatusEnum } from '../enums/clip-status.enum';
import { ClipSortEnum } from '../enums/clip-sort.enum';

export class FindAllClipsDto {
    /** `?status=IN_REVIEW,APPROVED` */
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.split(',') : value))
    @IsEnum(ClipStatusEnum, { each: true, message: 'is_enum' })
    status?: ClipStatusEnum[];

    @IsOptional()
    @Type(() => Number)
    @IsInt({ message: 'is_int' })
    @Min(1, { message: 'min' })
    @Max(200, { message: 'max' })
    limit?: number = 50;

    @IsOptional()
    @Type(() => Number)
    @IsInt({ message: 'is_int' })
    @Min(0, { message: 'min' })
    offset?: number = 0;

    @IsOptional()
    @IsEnum(ClipSortEnum, { message: 'is_enum' })
    sort?: ClipSortEnum = ClipSortEnum.NEW;
}
