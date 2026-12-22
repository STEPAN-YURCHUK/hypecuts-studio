import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Proposal } from './models/proposal.model';
import { ProposalRepository } from './repositories/proposal.repository';
import { ProposalService } from './services/proposal.service';
import { ProposalController } from './controllers/proposal.controller';
import { PlaybookModule } from '../playbook/playbook.module';

@Module({
    imports: [SequelizeModule.forFeature([Proposal]), PlaybookModule],
    controllers: [ProposalController],
    providers: [ProposalRepository, ProposalService],
    exports: [ProposalRepository, ProposalService],
})
export class ProposalModule {}
