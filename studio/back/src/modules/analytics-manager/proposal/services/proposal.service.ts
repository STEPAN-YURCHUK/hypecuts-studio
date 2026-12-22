import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/infrastructure/database/services/database.service';
import { PlaybookService } from '../../playbook/services/playbook.service';
import { ProposalRepository } from '../repositories/proposal.repository';
import { ProposalStatusEnum } from '../enums/proposal-status.enum';

@Injectable()
export class ProposalService {
    constructor(
        private readonly databaseService: DatabaseService,
        private readonly proposalRepository: ProposalRepository,
        private readonly playbookService: PlaybookService,
    ) {}

    async findAll(statuses?: ProposalStatusEnum[]) {
        return await this.proposalRepository.findAll(statuses);
    }

    /** Одобрение = патч в playbook + пересборка playbook.json, одной транзакцией. */
    async approve(id: number) {
        await this.databaseService.withTransaction({}, async (trx) => {
            const proposal = await this.proposalRepository.findOne(id, trx);
            if (!proposal) throw new HttpException('proposal_not_found', HttpStatus.NOT_FOUND);
            if (proposal.status !== ProposalStatusEnum.PENDING) throw new HttpException(`proposal_wrong_status:${proposal.status}`, HttpStatus.CONFLICT);
            if (proposal.playbookPatch) await this.playbookService.apply(proposal.playbookPatch, proposal.id, trx);
            await this.proposalRepository.decide(id, ProposalStatusEnum.APPROVED, null, trx);
        });
        await this.playbookService.writeFile();
        return await this.proposalRepository.findOne(id);
    }

    async reject(id: number, comment: string | null) {
        await this.databaseService.withTransaction({}, async (trx) => {
            const proposal = await this.proposalRepository.findOne(id, trx);
            if (!proposal) throw new HttpException('proposal_not_found', HttpStatus.NOT_FOUND);
            if (proposal.status !== ProposalStatusEnum.PENDING) throw new HttpException(`proposal_wrong_status:${proposal.status}`, HttpStatus.CONFLICT);
            await this.proposalRepository.decide(id, ProposalStatusEnum.REJECTED, comment, trx);
        });
        return await this.proposalRepository.findOne(id);
    }
}
