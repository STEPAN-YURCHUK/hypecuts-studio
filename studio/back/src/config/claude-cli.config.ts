import { ConfigService } from '@nestjs/config';
import { ClaudeCliConfig } from 'src/infrastructure/claude-cli/types/claude-cli-config.type';

export const getClaudeCliConfig = (configService: ConfigService): ClaudeCliConfig => {
    return {
        bin: configService.get<string>('CLAUDE_BIN') || 'claude',
        cwd: configService.get<string>('HYPECUTS_HOME'),
        timeoutMs: +(configService.get<number>('CLAUDE_TIMEOUT_MS') || 900_000),
    };
};
