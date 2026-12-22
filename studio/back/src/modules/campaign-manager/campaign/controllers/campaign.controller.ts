import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { CampaignService } from '../services/campaign.service';
import { CreateCampaignDto, UpdateCampaignDto } from '../dtos/campaign.dto';

@Controller('campaigns')
export class CampaignController {
    constructor(private readonly campaignService: CampaignService) {}

    /** Все кампании (и выключенные) с цифрами: клипы по статусам, просмотры, заработок. */
    @Get()
    async list() {
        return await this.campaignService.listWithStats();
    }

    @Post()
    async create(@Body() dto: CreateCampaignDto) {
        return await this.campaignService.create(dto);
    }

    @Patch(':id')
    async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCampaignDto) {
        return await this.campaignService.update(id, dto);
    }

    @Delete(':id')
    async remove(@Param('id', ParseIntPipe) id: number) {
        return await this.campaignService.remove(id);
    }
}
