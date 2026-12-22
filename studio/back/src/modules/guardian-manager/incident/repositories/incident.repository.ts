import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Incident } from '../models/incident.model';
import { IIncidentAttrs } from '../interfaces/incident.interface';
import { IncidentStatusEnum } from '../enums/incident-status.enum';

@Injectable()
export class IncidentRepository {
    constructor(@InjectModel(Incident) private readonly incidentModel: typeof Incident) {}

    /** Создать, если такой проблемы ещё не было. Возвращает null, если уже есть (дубль). */
    async createIfNew(data: IIncidentAttrs) {
        const [incident, created] = await this.incidentModel.findOrCreate({ where: { dedupeKey: data.dedupeKey }, defaults: data });
        return created ? incident : null;
    }

    async findOne(id: number) {
        return await this.incidentModel.findByPk(id);
    }

    async findByStatuses(statuses: IncidentStatusEnum[]) {
        return await this.incidentModel.findAll({ where: { status: { [Op.in]: statuses } }, order: [['createdAt', 'ASC']] });
    }

    async update(id: number, patch: Partial<IIncidentAttrs>) {
        await this.incidentModel.update(patch, { where: { id } });
    }

    async findRecent(limit: number) {
        return await this.incidentModel.findAll({ order: [['createdAt', 'DESC']], limit });
    }
}
