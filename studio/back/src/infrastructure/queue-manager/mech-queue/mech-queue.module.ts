import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { MECH_QUEUE } from './constants/mech-queue.constants';
import { MechQueueService } from './services/mech-queue.service';
import { MechJobRegistryService } from './services/mech-job-registry.service';
import { MechProcessor } from './processors/mech.processor';

@Module({
    imports: [
        BullModule.registerQueue({
            name: MECH_QUEUE,
            settings: {
                // Рендер идёт минуты: лок продлевается сам, пока процесс жив.
                // Упал бэк — через lockDuration джоба stalled и вернётся в очередь (до 3 раз)
                lockDuration: 120_000,
                maxStalledCount: 3,
            },
        }),
    ],
    providers: [MechQueueService, MechJobRegistryService, MechProcessor],
    exports: [MechQueueService, MechJobRegistryService],
})
export class MechQueueModule {}
