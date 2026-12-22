import { Module } from '@nestjs/common';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { StatModule } from '../stat/stat.module';
import { PlaybookModule } from '../playbook/playbook.module';
import { ProposalModule } from '../proposal/proposal.module';
import { AnalystService } from './services/analyst.service';
import { AnalystController } from './controllers/analyst.controller';

@Module({
    imports: [AgentRunModule, StatModule, PlaybookModule, ProposalModule],
    controllers: [AnalystController],
    providers: [AnalystService],
})
export class AnalystModule {}
