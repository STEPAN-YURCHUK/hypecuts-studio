import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Post } from './models/post.model';
import { PostRepository } from './repositories/post.repository';
import { PostService } from './services/post.service';
import { PostController } from './controllers/post.controller';

@Module({
    imports: [SequelizeModule.forFeature([Post])],
    controllers: [PostController],
    providers: [PostRepository, PostService],
    exports: [PostRepository],
})
export class PostModule {}
