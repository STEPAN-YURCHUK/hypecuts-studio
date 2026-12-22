import { Module } from '@nestjs/common';
import { ClipModule } from './clip/clip.module';
import { ClipErrorModule } from './clip-error/clip-error.module';
import { EditorModule } from './editor/editor.module';
import { ClipQuestionModule } from './clip-question/clip-question.module';
import { DesignModule } from './design/design.module';

@Module({
    imports: [DesignModule, ClipModule, ClipErrorModule, EditorModule, ClipQuestionModule],
})
export class ClipManagerModule {}
