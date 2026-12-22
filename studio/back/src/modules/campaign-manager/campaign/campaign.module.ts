import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Campaign } from './models/campaign.model';
import { CampaignRepository } from './repositories/campaign.repository';
import { CampaignService } from './services/campaign.service';
import { CampaignController } from './controllers/campaign.controller';

@Module({
    imports: [SequelizeModule.forFeature([Campaign])],
    controllers: [CampaignController],
    providers: [CampaignRepository, CampaignService],
    exports: [CampaignService],
})
export class CampaignModule {}
