import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { AGENT_QUEUE } from './constants/agent-queue.constants';
import { AgentQueueService } from './services/agent-queue.service';
import { AgentJobRegistryService } from './services/agent-job-registry.service';
import { AgentProcessor } from './processors/agent.processor';

@Module({
    imports: [
        BullModule.registerQueue({
            name: AGENT_QUEUE,
            settings: {
                // claude-запуск длится минуты: лок продлевается сам, пока процесс жив.
                // Упал бэк — через lockDuration джоба stalled и вернётся в очередь (до 3 раз)
                lockDuration: 120_000,
                maxStalledCount: 3,
            },
        }),
    ],
    providers: [AgentQueueService, AgentJobRegistryService, AgentProcessor],
    exports: [AgentQueueService, AgentJobRegistryService],
})
export class AgentQueueModule {}
