import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { AgentInstructionService } from '../services/agent-instruction.service';
import { UpdateAgentInstructionDto } from '../dtos/update-agent-instruction.dto';

/** «Агенты → Инструкции»: читать и править .claude/agents/*.md, история версий и откат. */
@Controller('agent-instructions')
export class AgentInstructionController {
    constructor(private readonly agentInstructionService: AgentInstructionService) {}

    @Get()
    async list() {
        return await this.agentInstructionService.list();
    }

    @Get(':name')
    async get(@Param('name') name: string) {
        return await this.agentInstructionService.get(name);
    }

    @Put(':name')
    async update(@Param('name') name: string, @Body() dto: UpdateAgentInstructionDto) {
        return await this.agentInstructionService.update(name, dto.body, dto.baseUpdatedAt);
    }

    @Get(':name/ru')
    async translate(@Param('name') name: string) {
        return await this.agentInstructionService.translate(name);
    }

    @Get(':name/versions/:id')
    async version(@Param('name') name: string, @Param('id') id: string) {
        return await this.agentInstructionService.version(name, id);
    }

    @Post(':name/versions/:id/restore')
    async restore(@Param('name') name: string, @Param('id') id: string) {
        return await this.agentInstructionService.restore(name, id);
    }
}
