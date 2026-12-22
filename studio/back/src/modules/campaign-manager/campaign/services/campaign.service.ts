import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, statSync } from 'fs';
import { join } from 'path';
import { CampaignRepository } from '../repositories/campaign.repository';
import { Campaign } from '../models/campaign.model';
import { ICampaignAttrs } from '../interfaces/campaign.interface';
import { CreateCampaignDto, UpdateCampaignDto } from '../dtos/campaign.dto';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Кампании Content Rewards: CRUD для дашборда + чтение для Editor, планировщика, импорта, Guardian. */
@Injectable()
export class CampaignService {
    constructor(
        private readonly configService: ConfigService,
        private readonly campaignRepository: CampaignRepository,
    ) {}

    async findAll() {
        return await this.campaignRepository.findAll();
    }

    async findActive() {
        return (await this.campaignRepository.findAll()).filter((c) => c.active);
    }

    async findByKey(key: string | null | undefined): Promise<Campaign | null> {
        return key ? await this.campaignRepository.findByKey(key) : null;
    }

    /** Кампании с цифрами для страницы «Кампании». */
    async listWithStats() {
        const [campaigns, stats] = await Promise.all([this.campaignRepository.findAll(), this.campaignRepository.stats()]);
        return campaigns.map((c) => ({ ...c.toJSON(), stats: stats[c.key] || { inWork: 0, inReview: 0, scheduled: 0, posted: 0, views: 0, earningsCents: 0 } }));
    }

    /** По подписи поста — какой кампании он (импорт истории из Posty). */
    async detectByCaption(caption: string): Promise<Campaign | null> {
        const text = caption.toLowerCase();
        return (await this.campaignRepository.findAll()).find((c) => c.keywords.some((k) => k && text.includes(k.toLowerCase()))) || null;
    }

    async create(dto: CreateCampaignDto) {
        const key = (dto.key || dto.title)
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40);
        if (!key) throw new HttpException('campaign_key_required', HttpStatus.BAD_REQUEST);
        if (await this.campaignRepository.findByKey(key)) throw new HttpException(`campaign_key_taken:${key}`, HttpStatus.CONFLICT);
        const data = this.toAttrs(dto);
        this.validate({ ...data, key } as ICampaignAttrs);
        return await this.campaignRepository.create({ ...data, key, title: dto.title } as ICampaignAttrs);
    }

    async update(id: number, dto: UpdateCampaignDto) {
        const campaign = await this.mustFind(id);
        const patch = this.toAttrs(dto);
        this.validate({ ...campaign.toJSON(), ...patch } as ICampaignAttrs);
        await this.campaignRepository.update(id, patch);
        return await this.campaignRepository.findOne(id);
    }

    /** Удалить можно только кампанию без клипов — иначе выключи её (история и сабмиты должны остаться). */
    async remove(id: number) {
        const campaign = await this.mustFind(id);
        const clips = await this.campaignRepository.countClips(campaign.key);
        if (clips) throw new HttpException(`campaign_has_clips:${clips}`, HttpStatus.CONFLICT);
        await this.campaignRepository.destroy(id);
        return { deleted: true };
    }

    private async mustFind(id: number) {
        const campaign = await this.campaignRepository.findOne(id);
        if (!campaign) throw new HttpException('campaign_not_found', HttpStatus.NOT_FOUND);
        return campaign;
    }

    private toAttrs(dto: Partial<CreateCampaignDto>): Partial<ICampaignAttrs> {
        const { crCampaign, key: _key, ...rest } = dto as CreateCampaignDto;
        const attrs: Partial<ICampaignAttrs> = { ...rest };
        if (crCampaign !== undefined) {
            const id = UUID_RE.exec(crCampaign || '')?.[0];
            if (crCampaign && !id) throw new HttpException('campaign_cr_link_invalid', HttpStatus.BAD_REQUEST);
            attrs.crCampaignId = id || null;
        }
        if (attrs.rules) attrs.rules = attrs.rules.map((r) => r.trim()).filter(Boolean);
        if (attrs.keywords) attrs.keywords = attrs.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
        return attrs;
    }

    /** Футаж должен существовать, сплиту нужны подписи половин, длины — в своём порядке. */
    private validate(c: ICampaignAttrs) {
        const home = this.configService.get<string>('HYPECUTS_HOME');
        const files = c.sources?.files || [];
        const dir = c.sources?.dir;
        if (!files.length && !dir) throw new HttpException('campaign_sources_required', HttpStatus.BAD_REQUEST);
        for (const f of files) if (!existsSync(join(home, f))) throw new HttpException(`campaign_source_missing:${f}`, HttpStatus.BAD_REQUEST);
        if (dir && !(existsSync(join(home, dir)) && statSync(join(home, dir)).isDirectory())) {
            throw new HttpException(`campaign_source_missing:${dir}`, HttpStatus.BAD_REQUEST);
        }
        if (c.layout === 'split' && !(c.labels?.length === 2)) throw new HttpException('campaign_split_needs_labels', HttpStatus.BAD_REQUEST);
        if ((c.minSec ?? 15) > (c.maxSec ?? 30)) throw new HttpException('campaign_length_invalid', HttpStatus.BAD_REQUEST);
    }
}
