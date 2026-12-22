import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Design, IDesignAttrs } from '../models/design.model';

@Injectable()
export class DesignRepository {
    constructor(@InjectModel(Design) private readonly designModel: typeof Design) {}

    async findAll() {
        return await this.designModel.findAll({ order: [['builtin', 'DESC'], ['createdAt', 'ASC']] });
    }

    async findOne(id: number) {
        return await this.designModel.findByPk(id);
    }

    async findDefault(kind: 'webcam' | 'no_webcam') {
        return await this.designModel.findOne({ where: { defaultFor: kind } });
    }

    async create(data: IDesignAttrs) {
        return await this.designModel.create(data);
    }

    async update(id: number, patch: Partial<IDesignAttrs>) {
        await this.designModel.update(patch, { where: { id } });
    }

    async clearDefault(kind: 'webcam' | 'no_webcam') {
        await this.designModel.update({ defaultFor: null }, { where: { defaultFor: kind } });
    }

    async destroy(id: number) {
        await this.designModel.destroy({ where: { id } });
    }

    /** Сколько клипов и источников используют дизайн. Свой SQL — модуль дизайнов не зависит от клипов. */
    async usage(): Promise<Record<number, { clips: number; targets: number }>> {
        const rows = await this.designModel.sequelize.query<any>(
            `SELECT d.id,
                    (SELECT count(*)::int FROM clips c WHERE c.design_id = d.id) AS clips,
                    (SELECT count(*)::int FROM scout_targets t WHERE t.design_id = d.id) AS targets
             FROM designs d`,
            { type: QueryTypes.SELECT },
        );
        return Object.fromEntries(rows.map((r) => [r.id, { clips: r.clips, targets: r.targets }]));
    }

    async releaseUsages(id: number) {
        await this.designModel.sequelize.query('UPDATE clips SET design_id = NULL WHERE design_id = :id', { replacements: { id } });
        await this.designModel.sequelize.query('UPDATE scout_targets SET design_id = NULL WHERE design_id = :id', { replacements: { id } });
    }

    /** Данные клипа для превью «как будет выглядеть этот клип». */
    async clipSample(clipId: number) {
        const [row] = await this.designModel.sequelize.query<any>(
            `SELECT c.id, c.streamer, c.game, c.hook1, c.hook2, c.start_sec, c.meta, s.local_path
             FROM clips c LEFT JOIN sources s ON s.id = c.source_id WHERE c.id = :id`,
            { replacements: { id: clipId }, type: QueryTypes.SELECT },
        );
        return row || null;
    }
}
