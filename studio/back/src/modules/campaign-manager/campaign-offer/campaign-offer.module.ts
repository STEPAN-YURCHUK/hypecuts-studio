import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { CampaignOffer } from './models/campaign-offer.model';
import { CampaignOfferRepository } from './repositories/campaign-offer.repository';
import { CampaignOfferService } from './services/campaign-offer.service';
import { CampaignOfferController } from './controllers/campaign-offer.controller';
import { CampaignModule } from '../campaign/campaign.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { ContentRewardsBrowserModule } from 'src/infrastructure/content-rewards-browser/content-rewards-browser.module';
import { FootageModule } from 'src/infrastructure/footage/footage.module';

/** Scout ищет и подключает кампании Content Rewards. */
@Module({
    imports: [SequelizeModule.forFeature([CampaignOffer]), CampaignModule, AgentRunModule, MechQueueModule, ContentRewardsBrowserModule, FootageModule],
    controllers: [CampaignOfferController],
    providers: [CampaignOfferRepository, CampaignOfferService],
})
export class CampaignOfferModule {}
