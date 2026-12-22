import { Body, Controller, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { CampaignOfferService } from '../services/campaign-offer.service';

class CampaignScoutModeDto {
    @IsIn(['auto', 'ask'], { message: 'is_in' })
    mode: 'auto' | 'ask';
}

@Controller('campaign-offers')
export class CampaignOfferController {
    constructor(private readonly campaignOfferService: CampaignOfferService) {}

    @Get()
    async list() {
        return await this.campaignOfferService.list();
    }

    /** Найти кампании сейчас, не дожидаясь утра. */
    @Post('scan')
    async scan() {
        return await this.campaignOfferService.scan();
    }

    @Put('mode')
    async setMode(@Body() dto: CampaignScoutModeDto) {
        return await this.campaignOfferService.setMode(dto.mode);
    }

    @Post(':id/accept')
    async accept(@Param('id', ParseIntPipe) id: number) {
        return await this.campaignOfferService.accept(id);
    }

    @Post(':id/reject')
    async reject(@Param('id', ParseIntPipe) id: number) {
        return await this.campaignOfferService.reject(id);
    }
}
