import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentRunRepository } from 'src/modules/agent-manager/agent-run/repositories/agent-run.repository';
import { ClipService } from 'src/modules/clip-manager/clip/services/clip.service';
import { ClipStatusEnum } from 'src/modules/clip-manager/clip/enums/clip-status.enum';
import { ProposalRepository } from 'src/modules/analytics-manager/proposal/repositories/proposal.repository';
import { ProposalStatusEnum } from 'src/modules/analytics-manager/proposal/enums/proposal-status.enum';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { IncidentRepository } from '../../incident/repositories/incident.repository';
import { IncidentStatusEnum } from '../../incident/enums/incident-status.enum';

/** Лёгкая сводка для сайдбара и «Нужно твоё внимание» на обзоре — опрашивается часто. */
@Injectable()
export class DashboardService {
    constructor(
        private readonly configService: ConfigService,
        private readonly clipService: ClipService,
        private readonly proposalRepository: ProposalRepository,
        private readonly incidentRepository: IncidentRepository,
        private readonly agentRunRepository: AgentRunRepository,
        private readonly settingService: SettingService,
    ) {}

    async summary() {
        const [review, proposals, incidents, { running }, rate, stock, guardianMode, agentsPaused] = await Promise.all([
            this.clipService.findAll({ statuses: [ClipStatusEnum.IN_REVIEW], limit: 1, offset: 0 }),
            this.proposalRepository.findAll([ProposalStatusEnum.PENDING]),
            this.incidentRepository.findByStatuses([IncidentStatusEnum.ESCALATED]),
            this.agentRunRepository.runningAndLast(),
            this.agentRunRepository.latestRateLimit(),
            this.clipService.stockCount(),
            this.settingService.guardianMode(),
            this.settingService.agentsPaused(),
        ]);
        return {
            publishMode: this.configService.get<string>('PUBLISH_MODE') === 'schedule' ? 'live' : 'draft',
            guardianMode,
            agentsPaused,
            inReview: review.total,
            proposalsPending: proposals.length,
            incidentsEscalated: incidents.length,
            incidents: incidents.slice(0, 5).map((i) => ({ id: i.id, summary: i.summary, severity: i.severity, createdAt: i.createdAt })),
            running: running.map((r) => ({ agent: r.agent, task: r.prompt.split('\n')[0].slice(0, 80), startedAt: r.startedAt })),
            subscription: rate?.rateLimit ? { fiveHour: rate.rateLimit.fiveHour, sevenDay: rate.rateLimit.sevenDay, capturedAt: rate.finishedAt } : null,
            stock,
        };
    }
}
