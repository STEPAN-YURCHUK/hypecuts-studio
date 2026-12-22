import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { ClipQuestion } from './models/clip-question.model';
import { ClipQuestionRepository } from './repositories/clip-question.repository';
import { ClipQuestionService } from './services/clip-question.service';
import { ClipQuestionController } from './controllers/clip-question.controller';
import { ClipModule } from '../clip/clip.module';
import { AgentRunModule } from 'src/modules/agent-manager/agent-run/agent-run.module';
import { RenderModule } from 'src/infrastructure/render/render.module';

@Module({
    imports: [SequelizeModule.forFeature([ClipQuestion]), ClipModule, AgentRunModule, RenderModule],
    controllers: [ClipQuestionController],
    providers: [ClipQuestionRepository, ClipQuestionService],
})
export class ClipQuestionModule {}
