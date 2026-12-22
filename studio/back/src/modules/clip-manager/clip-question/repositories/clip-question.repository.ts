import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { ClipQuestion } from '../models/clip-question.model';
import { IClipQuestionAttrs } from '../interfaces/clip-question.interface';

@Injectable()
export class ClipQuestionRepository {
    constructor(@InjectModel(ClipQuestion) private readonly clipQuestionModel: typeof ClipQuestion) {}

    async create(data: IClipQuestionAttrs) {
        return await this.clipQuestionModel.create(data);
    }

    async findOne(id: number) {
        return await this.clipQuestionModel.findByPk(id);
    }

    async findByClip(clipId: number) {
        return await this.clipQuestionModel.findAll({ where: { clipId }, order: [['createdAt', 'ASC']] });
    }

    async update(id: number, patch: Partial<IClipQuestionAttrs>) {
        await this.clipQuestionModel.update(patch, { where: { id } });
    }
}
