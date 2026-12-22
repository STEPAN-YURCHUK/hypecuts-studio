import { Controller, Delete, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ClipLifecycleService } from '../services/clip-lifecycle.service';

@Controller('clips')
export class ClipLifecycleController {
    constructor(private readonly clipLifecycleService: ClipLifecycleService) {}

    /** Снять с расписания → обратно на модерацию (посты в Posty удаляются). */
    @Post(':id/unschedule')
    async unschedule(@Param('id', ParseIntPipe) id: number) {
        return await this.clipLifecycleService.unschedule(id);
    }

    /** Удалить клип совсем (кроме уже вышедших). Если в расписании — сначала снимает из Posty. */
    @Delete(':id')
    async remove(@Param('id', ParseIntPipe) id: number) {
        return await this.clipLifecycleService.remove(id);
    }
}
