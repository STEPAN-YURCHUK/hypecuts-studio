import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ProposalService } from '../services/proposal.service';
import { RejectProposalDto } from '../dtos/reject-proposal.dto';
import { ProposalStatusEnum } from '../enums/proposal-status.enum';

@Controller('proposals')
export class ProposalController {
    constructor(private readonly proposalService: ProposalService) {}

    @Get()
    async findAll(@Query('status') status?: string) {
        const statuses = status ? (status.split(',').filter((s) => s in ProposalStatusEnum) as ProposalStatusEnum[]) : undefined;
        return await this.proposalService.findAll(statuses);
    }

    @Post(':id/approve')
    async approve(@Param('id', ParseIntPipe) id: number) {
        return await this.proposalService.approve(id);
    }

    @Post(':id/reject')
    async reject(@Param('id', ParseIntPipe) id: number, @Body() dto: RejectProposalDto) {
        return await this.proposalService.reject(id, dto.comment || null);
    }
}
