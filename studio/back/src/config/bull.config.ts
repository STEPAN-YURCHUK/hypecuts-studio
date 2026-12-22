import { BullRootModuleOptions } from '@nestjs/bull';
import { ConfigService } from '@nestjs/config';

export const getBullConfig = (configService: ConfigService): BullRootModuleOptions => {
    return {
        redis: {
            host: configService.get<string>('REDIS_HOST'),
            port: +configService.get<number>('REDIS_PORT'),
        },
        defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
            // История джоб — в agent_runs/posts, Redis не раздуваем
            removeOnComplete: 500,
            removeOnFail: 1000,
        },
    };
};
