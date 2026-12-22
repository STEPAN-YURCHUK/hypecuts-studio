import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AgentRun } from './models/agent-run.model';
import { AgentRunRepository } from './repositories/agent-run.repository';
import { AgentRunnerService } from './services/agent-runner.service';
import { AgentRunService } from './services/agent-run.service';
import { AgentPingService } from './services/agent-ping.service';
import { AgentStatsService } from './services/agent-stats.service';
import { AgentRunController } from './controllers/agent-run.controller';
import { QueueController } from './controllers/queue.controller';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { ClaudeCliModule } from 'src/infrastructure/claude-cli/claude-cli.module';
import { AgentQueueModule } from 'src/infrastructure/queue-manager/agent-queue/agent-queue.module';

@Module({
    imports: [SequelizeModule.forFeature([AgentRun]), ClaudeCliModule, AgentQueueModule, MechQueueModule],
    controllers: [AgentRunController, QueueController],
    providers: [AgentRunRepository, AgentRunnerService, AgentRunService, AgentPingService, AgentStatsService],
    // Агенты в других модулях: регистрируют джобы в очереди и запускают claude через раннер
    exports: [AgentRunnerService, AgentRunRepository, AgentQueueModule, ClaudeCliModule],
})
export class AgentRunModule {}
