import { Module } from '@nestjs/common';
import { ContentRewardsBrowserService } from './services/content-rewards-browser.service';

@Module({
    providers: [ContentRewardsBrowserService],
    exports: [ContentRewardsBrowserService],
})
export class ContentRewardsBrowserModule {}
