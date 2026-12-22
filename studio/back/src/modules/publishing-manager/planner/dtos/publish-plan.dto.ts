import { ArrayNotEmpty, IsArray, IsDateString, IsEnum, IsOptional } from 'class-validator';
import { PostPlatformEnum } from '../../post/enums/post-platform.enum';

/** Куда и когда выложить клип: площадки обязательны, время — нет (тогда ближайший свободный слот). */
export class PublishPlanDto {
    @IsArray({ message: 'is_array' })
    @ArrayNotEmpty({ message: 'array_not_empty' })
    @IsEnum(PostPlatformEnum, { each: true, message: 'is_enum' })
    platforms: PostPlatformEnum[];

    @IsOptional()
    @IsDateString({}, { message: 'is_date_string' })
    scheduledAt?: string | null;
}
