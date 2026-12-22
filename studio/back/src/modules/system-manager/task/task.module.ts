import { Module } from '@nestjs/common';
import { AgentQueueModule } from 'src/infrastructure/queue-manager/agent-queue/agent-queue.module';
import { MechQueueModule } from 'src/infrastructure/queue-manager/mech-queue/mech-queue.module';
import { PostModule } from 'src/modules/publishing-manager/post/post.module';
import { TaskService } from './services/task.service';
import { TaskController } from './controllers/task.controller';

/** Страница «Задачи»: очереди, расписание кронов, ближайшие публикации и сабмиты. */
@Module({
    imports: [AgentQueueModule, MechQueueModule, PostModule],
    controllers: [TaskController],
    providers: [TaskService],
})
export class TaskModule {}
