import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Transaction } from 'sequelize';
import { Clip } from '../../clip/models/clip.model';

@Injectable()
export class ClipErrorRepository {
    constructor(@InjectModel(Clip) private readonly clipModel: typeof Clip) {}

    async findOneForCheck(id: number, transaction?: Transaction) {
        return await this.clipModel.findByPk(id, { attributes: ['id', 'status'], transaction });
    }
}
