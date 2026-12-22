import { IsISO8601, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AGENT_INSTRUCTION_MIN_BODY } from '../constants/agent-instruction.constants';

export class UpdateAgentInstructionDto {
    /** Текст инструкции без шапки (name/description/model остаются как есть). */
    @IsString({ message: 'is_string' })
    @MinLength(AGENT_INSTRUCTION_MIN_BODY, { message: 'min_length' })
    @MaxLength(60_000, { message: 'max_length' })
    body: string;

    /** updatedAt версии, которую правил человек — если файл успели поменять, вернём конфликт. */
    @IsOptional()
    @IsISO8601({}, { message: 'is_iso8601' })
    baseUpdatedAt?: string;
}
