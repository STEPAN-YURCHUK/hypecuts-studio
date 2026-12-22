import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { CampaignOffer } from '../models/campaign-offer.model';
import { ICampaignOfferAttrs } from '../interfaces/campaign-offer.interface';
import { CampaignOfferStatusEnum } from '../enums/campaign-offer-status.enum';

@Injectable()
export class CampaignOfferRepository {
    constructor(@InjectModel(CampaignOffer) private readonly offerModel: typeof CampaignOffer) {}

    async findRecent(limit = 60) {
        return await this.offerModel.findAll({ order: [['updatedAt', 'DESC']], limit });
    }

    async findOne(id: number) {
        return await this.offerModel.findByPk(id);
    }

    async findByIds(ids: number[]) {
        return await this.offerModel.findAll({ where: { id: { [Op.in]: ids } } });
    }

    async knownCrIds(): Promise<Set<string>> {
        return new Set((await this.offerModel.findAll({ attributes: ['crCampaignId'] })).map((o) => o.crCampaignId));
    }

    async findByStatus(statuses: CampaignOfferStatusEnum[]) {
        return await this.offerModel.findAll({ where: { status: { [Op.in]: statuses } } });
    }

    async create(data: Partial<ICampaignOfferAttrs>) {
        return await this.offerModel.create(data as ICampaignOfferAttrs);
    }

    async update(id: number, patch: Partial<ICampaignOfferAttrs>) {
        await this.offerModel.update(patch, { where: { id } });
    }
}
