import { Module } from '@nestjs/common';
import { YtdlpService } from './services/ytdlp.service';

@Module({
    providers: [YtdlpService],
    exports: [YtdlpService],
})
export class YtdlpModule {}
