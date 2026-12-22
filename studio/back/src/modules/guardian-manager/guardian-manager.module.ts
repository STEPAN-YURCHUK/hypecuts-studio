import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Incident } from './incident/models/incident.model';
import { IncidentRepository } from './incident/repositories/incident.repository';
import { IncidentService } from './incident/services/incident.service';
import { GuardianController } from './incident/controllers/guardian.controller';
import { GuardianService } from './guardian/services/guardian.service';
import { DigestService } from './digest/services/digest.service';
import { DashboardService } from './dashboard/services/dashboard.service';
import { DashboardController } from './dashboard/controllers/dashboard.controller';
import { ProposalModule } from 'src/modules/analytics-manager/proposal/proposal.module';
import { CampaignModule } from 'src/modules/campaign-manager/campaign/campaign.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { ClipModule } from 'src/modules/clip-manager/clip/clip.module';
import { PostModule } from 'src/modules/publishing-manager/post/post.module';
import { StatModule } from 'src/modules/analytics-manager/stat/stat.module';
import { ScoutModule } from 'src/modules/source-manager/scout/scout.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { ContentRewardsBrowserModule } from 'src/infrastructure/content-rewards-browser/content-rewards-browser.module';

/** Guardian: следит за системой, чинит сам, пишет человеку, когда не уверен. */
@Module({
    imports: [
        SequelizeModule.forFeature([Incident]),
        AgentRunModule,
        ClipModule,
        PostModule,
        StatModule,
        ScoutModule,
        MechQueueModule,
        ContentRewardsBrowserModule,
        ProposalModule,
        CampaignModule,
    ],
    controllers: [GuardianController, DashboardController],
    providers: [IncidentRepository, IncidentService, GuardianService, DigestService, DashboardService],
})
export class GuardianManagerModule {}
