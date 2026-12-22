import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ClipQuestionService } from '../services/clip-question.service';
import { AskClipQuestionDto } from '../dtos/ask-clip-question.dto';

@Controller('clips/:clipId/questions')
export class ClipQuestionController {
    constructor(private readonly clipQuestionService: ClipQuestionService) {}

    @Get()
    async list(@Param('clipId', ParseIntPipe) clipId: number) {
        return await this.clipQuestionService.list(clipId);
    }

    /** Вопрос Editor'у; ответ придёт асинхронно (поле answer, status ANSWERED). */
    @Post()
    async ask(@Param('clipId', ParseIntPipe) clipId: number, @Body() dto: AskClipQuestionDto) {
        return await this.clipQuestionService.ask(clipId, dto.question);
    }
}
