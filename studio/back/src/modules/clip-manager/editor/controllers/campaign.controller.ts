import { Body, Controller, Param, Post } from '@nestjs/common';
import { CampaignEditorService } from '../services/campaign-editor.service';
import { ProduceCampaignClipDto } from '../dtos/produce-campaign-clip.dto';

/** Список/CRUD кампаний — в campaign-manager; здесь только «сделать клип кампании сейчас». */
@Controller('campaigns')
export class CampaignClipController {
    constructor(private readonly campaignEditorService: CampaignEditorService) {}

    @Post(':key/clips')
    async produce(@Param('key') key: string, @Body() dto: ProduceCampaignClipDto) {
        return await this.campaignEditorService.produce(key, dto.idea);
    }
}
