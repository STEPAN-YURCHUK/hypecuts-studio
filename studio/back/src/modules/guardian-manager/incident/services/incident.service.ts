import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { IncidentRepository } from '../repositories/incident.repository';
import { IncidentStatusEnum } from '../enums/incident-status.enum';

@Injectable()
export class IncidentService {
    constructor(private readonly incidentRepository: IncidentRepository) {}

    async findRecent(limit = 50) {
        return await this.incidentRepository.findRecent(limit);
    }

    /** Человек закрыл (апелляцию подал, разобрался руками). */
    async resolve(id: number) {
        const incident = await this.incidentRepository.findOne(id);
        if (!incident) throw new HttpException('incident_not_found', HttpStatus.NOT_FOUND);
        await this.incidentRepository.update(id, { status: IncidentStatusEnum.RESOLVED, resolvedAt: new Date() });
        return await this.incidentRepository.findOne(id);
    }
}
