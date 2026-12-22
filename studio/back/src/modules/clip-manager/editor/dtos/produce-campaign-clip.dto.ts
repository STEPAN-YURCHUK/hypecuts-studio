import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ProduceCampaignClipDto {
    /** Подсказка Editor'у: «про новые гаджеты», «только сцены с Японией». */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(500, { message: 'max_length' })
    idea?: string;
}
