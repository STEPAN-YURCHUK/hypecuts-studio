import { IsString, MaxLength, MinLength } from 'class-validator';

export class AskClipQuestionDto {
    @IsString({ message: 'is_string' })
    @MinLength(2, { message: 'min_length' })
    @MaxLength(1000, { message: 'max_length' })
    question: string;
}
