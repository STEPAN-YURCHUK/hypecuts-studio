import { Injectable } from '@nestjs/common';
import { PostRepository } from '../repositories/post.repository';
import { FindAllPostsInput } from '../types/find-all-posts-input.type';
import { FindAllPostsData } from '../types/find-all-posts-data.type';

@Injectable()
export class PostService {
    constructor(private readonly postRepository: PostRepository) {}

    async findAll(input: FindAllPostsInput) {
        return await this.postRepository.findAll({ from: input.from, to: input.to } satisfies FindAllPostsData);
    }
}
