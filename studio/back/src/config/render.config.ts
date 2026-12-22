import { ConfigService } from '@nestjs/config';
import { join } from 'path';
import { RenderConfig } from 'src/infrastructure/render/types/render-config.type';

export const getRenderConfig = (configService: ConfigService): RenderConfig => {
    const home = configService.get<string>('HYPECUTS_HOME');
    return {
        home,
        python: configService.get<string>('RENDER_PYTHON') || join(home, '.venv/bin/python'),
        timeoutMs: +(configService.get<number>('RENDER_TIMEOUT_MS') || 600_000),
    };
};
