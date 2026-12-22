import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { CreateCandidateDto } from '../dtos/create-candidate.dto';
import { UpdateClipDto } from '../dtos/update-clip.dto';
import { CreateCandidateInput } from '../types/create-candidate-input.type';
import { UpdateClipInput } from '../types/update-clip-input.type';
import { Response } from 'express';
import { ClipService } from '../services/clip.service';
import { ClipModerationService } from '../services/clip-moderation.service';
import { CreateClipDto } from '../dtos/create-clip.dto';
import { FindAllClipsDto } from '../dtos/find-all-clips.dto';
import { RejectClipDto } from '../dtos/reject-clip.dto';
import { CreateClipInput } from '../types/create-clip-input.type';
import { FindAllClipsInput } from '../types/find-all-clips-input.type';
import { RejectClipInput } from '../types/reject-clip-input.type';

@Controller('clips')
export class ClipController {
    constructor(
        private readonly clipService: ClipService,
        private readonly clipModerationService: ClipModerationService,
    ) {}

    @Post()
    async create(@Body() dto: CreateClipDto) {
        return await this.clipService.create({ ...dto, killTimes: dto.killTimes || [] } satisfies CreateClipInput);
    }

    /** Кандидат для Editor-агента (до появления Scout — руками из дашборда). */
    @Post('candidates')
    async createCandidate(@Body() dto: CreateCandidateDto) {
        return await this.clipService.createCandidate({ ...dto } satisfies CreateCandidateInput);
    }

    @Patch(':id')
    async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateClipDto) {
        return await this.clipService.update(id, { ...dto } satisfies UpdateClipInput);
    }

    @Get()
    async findAll(@Query() dto: FindAllClipsDto) {
        return await this.clipService.findAll({
            statuses: dto.status,
            limit: dto.limit,
            offset: dto.offset,
            sort: dto.sort,
        } satisfies FindAllClipsInput);
    }

    @Get(':id')
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return await this.clipService.findOne(id);
    }

    /** mp4 для плеера модерации; sendFile сам отдаёт Range — перемотка работает. */
    @Get(':id/video')
    async video(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
        res.sendFile(await this.clipService.videoAbsPath(id));
    }

    @Post(':id/approve')
    async approve(@Param('id', ParseIntPipe) id: number) {
        return await this.clipModerationService.approve(id);
    }

    @Post(':id/review-notify')
    async reviewNotify(@Param('id', ParseIntPipe) id: number) {
        return await this.clipModerationService.resendReview(id);
    }

    @Post(':id/reject')
    async reject(@Param('id', ParseIntPipe) id: number, @Body() dto: RejectClipDto) {
        return await this.clipModerationService.reject(id, { comment: dto.comment } satisfies RejectClipInput);
    }
}
