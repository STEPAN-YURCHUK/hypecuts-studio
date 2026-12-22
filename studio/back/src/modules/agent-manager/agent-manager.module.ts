import { Module } from '@nestjs/common';
import { AgentRunModule } from './agent-run/agent-run.module';
import { AgentQueueModule } from 'src/infrastructure/queue-manager/agent-queue/agent-queue.module';

@Module({
    imports: [AgentQueueModule, AgentRunModule],
})
export class AgentManagerModule {}
