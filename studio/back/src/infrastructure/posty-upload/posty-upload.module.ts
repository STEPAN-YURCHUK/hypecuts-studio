import { Module } from '@nestjs/common';
import { PostyUploadService } from './services/posty-upload.service';

@Module({
    providers: [PostyUploadService],
    exports: [PostyUploadService],
})
export class PostyUploadModule {}
