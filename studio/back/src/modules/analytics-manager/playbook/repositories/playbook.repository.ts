import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Transaction } from 'sequelize';
import { PlaybookEntry } from '../models/playbook-entry.model';

@Injectable()
export class PlaybookRepository {
    constructor(@InjectModel(PlaybookEntry) private readonly playbookModel: typeof PlaybookEntry) {}

    async findAll() {
        return await this.playbookModel.findAll({ order: [['key', 'ASC']] });
    }

    async findOne(key: string) {
        return await this.playbookModel.findOne({ where: { key } });
    }

    async upsert(key: string, value: any, proposalId: number | null, transaction?: Transaction) {
        const existing = await this.playbookModel.findOne({ where: { key }, transaction });
        if (existing) {
            await existing.update({ value, proposalId, version: existing.version + 1 }, { transaction });
            return existing;
        }
        return await this.playbookModel.create({ key, value, proposalId, version: 1 }, { transaction });
    }
}
