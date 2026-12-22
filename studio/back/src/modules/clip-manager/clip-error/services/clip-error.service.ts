import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Transaction } from 'sequelize';
import { ClipErrorRepository } from '../repositories/clip-error.repository';
import { ClipStatusEnum } from '../../clip/enums/clip-status.enum';

@Injectable()
export class ClipErrorService {
    constructor(private readonly clipErrorRepository: ClipErrorRepository) {}

    async checkExists(id: number, transaction?: Transaction) {
        const clip = await this.clipErrorRepository.findOneForCheck(id, transaction);
        if (!clip) {
            throw new HttpException('clip_not_found', HttpStatus.NOT_FOUND);
        }
        return clip;
    }

    async checkStatus(id: number, allowed: ClipStatusEnum[], transaction?: Transaction) {
        const clip = await this.checkExists(id, transaction);
        if (!allowed.includes(clip.status)) {
            throw new HttpException(`clip_wrong_status:${clip.status}`, HttpStatus.CONFLICT);
        }
        return clip;
    }
}
