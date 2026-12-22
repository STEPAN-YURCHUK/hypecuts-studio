import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bull';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { TelegramModule } from './infrastructure/telegram/telegram.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { getBullConfig } from './config/bull.config';
import { SourceManagerModule } from './modules/source-manager/source-manager.module';
import { ClipManagerModule } from './modules/clip-manager/clip-manager.module';
import { PublishingManagerModule } from './modules/publishing-manager/publishing-manager.module';
import { AgentManagerModule } from './modules/agent-manager/agent-manager.module';
import { AnalyticsManagerModule } from './modules/analytics-manager/analytics-manager.module';
import { GuardianManagerModule } from './modules/guardian-manager/guardian-manager.module';
import { SettingModule } from './modules/system-manager/setting/setting.module';
import { BackupModule } from './modules/system-manager/backup/backup.module';
import { TaskModule } from './modules/system-manager/task/task.module';
import { AgentInstructionModule } from './modules/system-manager/agent-instruction/agent-instruction.module';
import { CampaignModule } from './modules/campaign-manager/campaign/campaign.module';
import { CampaignOfferModule } from './modules/campaign-manager/campaign-offer/campaign-offer.module';

@Module({
    imports: [
        ConfigModule.forRoot({
            envFilePath: `${process.env.NODE_ENV ? '.' + process.env.NODE_ENV + '.env' : '.env'}`,
            isGlobal: true,
        }),
        ScheduleModule.forRoot(),
        EventEmitterModule.forRoot(),
        BullModule.forRootAsync({ inject: [ConfigService], useFactory: getBullConfig }),
        DatabaseModule,
        TelegramModule,
        SettingModule,
        SourceManagerModule,
        ClipManagerModule,
        PublishingManagerModule,
        AgentManagerModule,
        AnalyticsManagerModule,
        GuardianManagerModule,
        CampaignModule,
        CampaignOfferModule,
        BackupModule,
        TaskModule,
        AgentInstructionModule,
    ],
})
export class AppModule {}
