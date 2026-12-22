import { Module } from '@nestjs/common';
import { ClipModule } from '../clip/clip.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { RenderModule } from 'src/infrastructure/render/render.module';
import { EditorService } from './services/editor.service';
import { CampaignEditorService } from './services/campaign-editor.service';
import { CampaignClipController } from './controllers/campaign.controller';
import { CampaignModule } from 'src/modules/campaign-manager/campaign/campaign.module';
import { PlaybookModule } from 'src/modules/analytics-manager/playbook/playbook.module';

@Module({
    imports: [ClipModule, AgentRunModule, MechQueueModule, RenderModule, PlaybookModule, CampaignModule],
    controllers: [CampaignClipController],
    providers: [EditorService, CampaignEditorService],
})
export class EditorModule {}
