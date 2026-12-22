import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { Proposal } from '../models/proposal.model';
import { IProposalAttrs } from '../interfaces/proposal.interface';
import { ProposalStatusEnum } from '../enums/proposal-status.enum';

@Injectable()
export class ProposalRepository {
    constructor(@InjectModel(Proposal) private readonly proposalModel: typeof Proposal) {}

    async createMany(data: IProposalAttrs[]) {
        return await this.proposalModel.bulkCreate(data);
    }

    async findAll(statuses?: ProposalStatusEnum[]) {
        return await this.proposalModel.findAll({
            where: statuses?.length ? { status: { [Op.in]: statuses } } : {},
            order: [['createdAt', 'DESC']],
            limit: 100,
        });
    }

    async findOne(id: number, transaction?: Transaction) {
        return await this.proposalModel.findByPk(id, { transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
    }

    async decide(id: number, status: ProposalStatusEnum, comment: string | null, transaction?: Transaction) {
        await this.proposalModel.update({ status, decisionComment: comment, decidedAt: new Date() }, { where: { id }, transaction });
    }
}
