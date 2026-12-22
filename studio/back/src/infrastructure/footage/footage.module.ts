import { Module } from '@nestjs/common';
import { FootageService } from './services/footage.service';

@Module({
    providers: [FootageService],
    exports: [FootageService],
})
export class FootageModule {}
