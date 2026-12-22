import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ScoutTargetService } from '../services/scout-target.service';
import { CreateScoutTargetDto, UpdateScoutTargetDto } from '../dtos/scout-target.dto';

@Controller('scout/targets')
export class ScoutTargetController {
    constructor(private readonly scoutTargetService: ScoutTargetService) {}

    @Get()
    async list() {
        return await this.scoutTargetService.list();
    }

    /** Подсказки категорий Twitch для «＋ Игра». */
    @Get('games')
    async searchGames(@Query('q') q: string) {
        return await this.scoutTargetService.searchGames(q);
    }

    @Post()
    async create(@Body() dto: CreateScoutTargetDto) {
        return await this.scoutTargetService.create(dto);
    }

    @Patch(':id')
    async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateScoutTargetDto) {
        return await this.scoutTargetService.update(id, dto);
    }

    @Delete(':id')
    async remove(@Param('id', ParseIntPipe) id: number) {
        return await this.scoutTargetService.remove(id);
    }
}
