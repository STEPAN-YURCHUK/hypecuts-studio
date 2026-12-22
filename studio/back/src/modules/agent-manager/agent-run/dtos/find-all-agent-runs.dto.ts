import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AgentNameEnum } from '../enums/agent-name.enum';

export class FindAllAgentRunsDto {
    @IsOptional()
    @IsEnum(AgentNameEnum, { message: 'is_enum' })
    agent?: AgentNameEnum;

    /** ok — успешные, failed — с ошибкой или по таймауту, running — идут сейчас. */
    @IsOptional()
    @IsIn(['ok', 'failed', 'running'], { message: 'is_in' })
    status?: 'ok' | 'failed' | 'running';

    /** Семейство модели: opus / sonnet / haiku. */
    @IsOptional()
    @IsIn(['fable', 'opus', 'sonnet', 'haiku'], { message: 'is_in' })
    model?: 'fable' | 'opus' | 'sonnet' | 'haiku';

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
}
