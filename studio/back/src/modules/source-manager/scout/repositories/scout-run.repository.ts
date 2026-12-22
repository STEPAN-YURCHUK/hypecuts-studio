import { jsonSafe } from 'src/shared/utils/json-safe.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { ScoutRun } from '../models/scout-run.model';
import { IScoutRunAttrs } from '../interfaces/scout-run.interface';

@Injectable()
export class ScoutRunRepository {
    constructor(@InjectModel(ScoutRun) private readonly scoutRunModel: typeof ScoutRun) {}

    async create(data: IScoutRunAttrs) {
        return await this.scoutRunModel.create(data);
    }

    async findOne(id: number) {
        return await this.scoutRunModel.findByPk(id);
    }

    async update(id: number, patch: Partial<IScoutRunAttrs>) {
        await this.scoutRunModel.update(jsonSafe(patch), { where: { id } });
    }

    async findRecent(limit: number) {
        return await this.scoutRunModel.findAll({ order: [['createdAt', 'DESC']], limit });
    }
}
