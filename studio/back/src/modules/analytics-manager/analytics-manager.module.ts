import { Module } from '@nestjs/common';
import { StatModule } from './stat/stat.module';
import { ProposalModule } from './proposal/proposal.module';
import { PlaybookModule } from './playbook/playbook.module';
import { AnalystModule } from './analyst/analyst.module';

@Module({
    imports: [StatModule, ProposalModule, PlaybookModule, AnalystModule],
})
export class AnalyticsManagerModule {}
