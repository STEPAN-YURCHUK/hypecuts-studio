import { Controller, Get, Query } from '@nestjs/common';
import { PostService } from '../services/post.service';
import { FindAllPostsDto } from '../dtos/find-all-posts.dto';
import { FindAllPostsInput } from '../types/find-all-posts-input.type';

@Controller('posts')
export class PostController {
    constructor(private readonly postService: PostService) {}

    /** `?from=2026-11-16T00:00:00Z&to=2026-11-23T00:00:00Z` */
    @Get()
    async findAll(@Query() dto: FindAllPostsDto) {
        return await this.postService.findAll({ from: dto.from, to: dto.to } satisfies FindAllPostsInput);
    }
}
