import { Module } from '@nestjs/common';
import { ClaudeCliModule } from 'src/infrastructure/claude-cli/claude-cli.module';
import { AgentInstructionService } from './services/agent-instruction.service';
import { AgentInstructionController } from './controllers/agent-instruction.controller';

/** Инструкции агентов с дашборда. */
@Module({
    imports: [ClaudeCliModule],
    controllers: [AgentInstructionController],
    providers: [AgentInstructionService],
})
export class AgentInstructionModule {}
