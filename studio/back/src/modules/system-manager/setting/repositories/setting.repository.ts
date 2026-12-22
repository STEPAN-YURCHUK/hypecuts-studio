import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Setting } from '../models/setting.model';

@Injectable()
export class SettingRepository {
    constructor(@InjectModel(Setting) private readonly settingModel: typeof Setting) {}

    async get(key: string) {
        return (await this.settingModel.findByPk(key))?.value ?? null;
    }

    async set(key: string, value: any) {
        await this.settingModel.upsert({ key, value });
    }

    async remove(key: string) {
        await this.settingModel.destroy({ where: { key } });
    }
}
