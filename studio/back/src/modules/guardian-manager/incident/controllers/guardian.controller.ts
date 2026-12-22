import { Body, Controller, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { IncidentService } from '../services/incident.service';
import { GuardianService } from '../../guardian/services/guardian.service';
import { DigestService } from '../../digest/services/digest.service';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { UpdateGuardianSettingsDto } from '../dtos/update-guardian-settings.dto';

@Controller('guardian')
export class GuardianController {
    constructor(
        private readonly incidentService: IncidentService,
        private readonly guardianService: GuardianService,
        private readonly settingService: SettingService,
        private readonly digestService: DigestService,
    ) {}

    @Get('incidents')
    async incidents() {
        return await this.incidentService.findRecent();
    }

    @Post('incidents/:id/resolve')
    async resolve(@Param('id', ParseIntPipe) id: number) {
        return await this.incidentService.resolve(id);
    }

    @Post('incidents/:id/redecide')
    async redecide(@Param('id', ParseIntPipe) id: number) {
        return await this.guardianService.redecide(id);
    }

    /** Человек видит в приложении плашку «Visibility restricted» — разобрать сразу с этим фактом. */
    @Post('incidents/:id/restricted')
    async restricted(@Param('id', ParseIntPipe) id: number) {
        return await this.guardianService.redecide(id, 'Visibility restricted — not eligible for the For You feed: Unoriginal, low-quality, and QR code content');
    }

    @Get('settings')
    async settings() {
        return { mode: await this.settingService.guardianMode(), agentsPaused: await this.settingService.agentsPaused() };
    }

    @Put('settings')
    async updateSettings(@Body() dto: UpdateGuardianSettingsDto) {
        await this.settingService.setGuardianMode(dto.mode);
        return await this.settings();
    }

    @Post('resume-agents')
    async resumeAgents() {
        await this.settingService.resumeAgents();
        return await this.settings();
    }

    /** Утренняя сводка прямо сейчас (в Telegram). */
    @Post('digest')
    async digest() {
        return await this.digestService.send();
    }

    /** Проверить всё сейчас, не дожидаясь 15 минут. */
    @Post('scan')
    async scan() {
        return await this.guardianService.enqueueScan();
    }
}
