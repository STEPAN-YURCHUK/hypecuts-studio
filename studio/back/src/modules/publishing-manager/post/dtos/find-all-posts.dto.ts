import { Type } from 'class-transformer';
import { IsDate } from 'class-validator';

export class FindAllPostsDto {
    @Type(() => Date)
    @IsDate({ message: 'is_date' })
    from: Date;

    @Type(() => Date)
    @IsDate({ message: 'is_date' })
    to: Date;
}
