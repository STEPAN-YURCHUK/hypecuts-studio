import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { DesignService } from '../services/design.service';
import { CreateDesignDto, DesignChatDto, DesignDefaultDto, DesignPreviewDto, UpdateDesignDto } from '../dtos/design.dto';

@Controller('designs')
export class DesignController {
    constructor(private readonly designService: DesignService) {}

    @Get()
    async list() {
        return await this.designService.list();
    }

    @Get(':id')
    async get(@Param('id', ParseIntPipe) id: number) {
        return await this.designService.get(id);
    }

    /** PNG-кадр: образец или конкретный клип (?clipId=) в этом дизайне. */
    @Get(':id/preview.png')
    async preview(@Param('id', ParseIntPipe) id: number, @Query('clipId') clipId: string | undefined, @Res() res: Response) {
        const file = await this.designService.preview(id, clipId ? Number(clipId) : undefined);
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(file, { dotfiles: 'allow' });
    }

    /** Превью несохранённого черновика из редактора. */
    @Post(':id/preview.png')
    async previewDraft(@Param('id', ParseIntPipe) id: number, @Body() dto: DesignPreviewDto, @Res() res: Response) {
        const file = await this.designService.preview(id, dto.clipId, dto.spec);
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(file, { dotfiles: 'allow' });
    }

    @Post()
    async create(@Body() dto: CreateDesignDto) {
        return await this.designService.create(dto);
    }

    @Patch(':id')
    async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDesignDto) {
        return await this.designService.update(id, dto);
    }

    @Delete(':id')
    async remove(@Param('id', ParseIntPipe) id: number) {
        return await this.designService.remove(id);
    }

    @Post(':id/default')
    async setDefault(@Param('id', ParseIntPipe) id: number, @Body() dto: DesignDefaultDto) {
        return await this.designService.setDefault(id, dto.kind);
    }

    /** «Настрой через чат». */
    @Post(':id/chat')
    async chat(@Param('id', ParseIntPipe) id: number, @Body() dto: DesignChatDto) {
        return await this.designService.chat(id, dto.message, dto.spec);
    }
}
