import { Controller, Get } from '@nestjs/common';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';

/** Состояние очередей для обзора дашборда. */
@Controller('queues')
export class QueueController {
    constructor(
        private readonly agentQueueService: AgentQueueService,
        private readonly mechQueueService: MechQueueService,
    ) {}

    @Get()
    async counts() {
        const [agent, mech] = await Promise.all([this.agentQueueService.counts(), this.mechQueueService.counts()]);
        return { agent, mech };
    }
}
