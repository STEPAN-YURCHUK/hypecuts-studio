import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { RenderModule } from 'src/infrastructure/render/render.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { Design } from './models/design.model';
import { DesignRepository } from './repositories/design.repository';
import { DesignService } from './services/design.service';
import { DesignController } from './controllers/design.controller';

/** Дизайны оболочки клипа (страница «Дизайны»). */
@Module({
    imports: [SequelizeModule.forFeature([Design]), RenderModule, AgentRunModule],
    controllers: [DesignController],
    providers: [DesignRepository, DesignService],
    exports: [DesignService],
})
export class DesignModule {}
