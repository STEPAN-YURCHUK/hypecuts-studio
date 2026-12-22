import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RejectProposalDto {
    /** Почему нет — Analyst увидит и не будет предлагать то же самое. */
    @IsOptional()
    @IsString({ message: 'is_string' })
    @MaxLength(1000, { message: 'max_length' })
    comment?: string;
}
