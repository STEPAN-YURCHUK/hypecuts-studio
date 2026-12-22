import { Module } from '@nestjs/common';
import { RenderService } from './services/render.service';

@Module({
    providers: [RenderService],
    exports: [RenderService],
})
export class RenderModule {}
