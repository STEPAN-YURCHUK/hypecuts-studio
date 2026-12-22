import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { HttpException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { Job } from 'bull';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { AGENT_JOB } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { TelegramService } from 'src/infrastructure/telegram/services/telegram.service';
import { TELEGRAM_EVENT } from 'src/infrastructure/telegram/constants/telegram.constants';
import { TelegramCallbackEvent } from 'src/infrastructure/telegram/types/telegram-events.type';
import { escapeHtml } from 'src/infrastructure/telegram/utils/telegram-escape.util';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { AnalyticsService } from '../../stat/services/analytics.service';
import { PlaybookService } from '../../playbook/services/playbook.service';
import { ProposalRepository } from '../../proposal/repositories/proposal.repository';
import { ProposalService } from '../../proposal/services/proposal.service';
import { ProposalStatusEnum } from '../../proposal/enums/proposal-status.enum';
import { SettingService } from 'src/modules/system-manager/setting/services/setting.service';
import { ANALYST_SCHEMA, IDEA_CALLBACK_RE } from '../constants/analyst.constants';
import { CRON_TASK } from 'src/modules/system-manager/task/constants/task.constants';

type AnalystOutput = {
    summary: string;
    proposals: { title: string; text: string; evidence: string; playbookPatch: Record<string, any> }[];
};

/**
 * Analyst: раз в 6 ч — датасет постов → агент → идеи (PENDING) в базу и в Telegram с кнопками.
 * Одобренная идея меняет playbook, который читают Editor, Scout и планировщик.
 */
@Injectable()
export class AnalystService implements OnModuleInit {
    private readonly logger = new Logger(AnalystService.name);

    constructor(
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly telegramService: TelegramService,
        private readonly analyticsService: AnalyticsService,
        private readonly playbookService: PlaybookService,
        private readonly proposalRepository: ProposalRepository,
        private readonly proposalService: ProposalService,
        private readonly settingService: SettingService,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.ANALYST_RUN, (_data, job) => this.run(job));
    }

    // Через 30 мин после сбора статистики (тот идёт в :15 каждые 3 ч)
    @Cron('45 */6 * * *', { name: CRON_TASK.ANALYST })
    async onSchedule() {
        if (await this.settingService.agentsPaused()) return;
        await this.enqueue();
    }

    async enqueue() {
        const job = await this.agentQueueService.enqueue(AGENT_JOB.ANALYST_RUN, {}, { jobId: `analyst-${new Date().toISOString().slice(0, 13)}`, attempts: 2 });
        return { jobId: job.id };
    }

    private async run(job: Job) {
        const dataset = await this.analyticsService.datasetForAgent(30);
        if (!dataset.count) return { skipped: 'no posts' };

        const pending = await this.proposalRepository.findAll([ProposalStatusEnum.PENDING]);
        const rejected = (await this.proposalRepository.findAll([ProposalStatusEnum.REJECTED])).slice(0, 15);
        const playbook = await this.playbookService.all();

        const { output, agentRunId } = await this.agentRunnerService.run<AnalystOutput>({
            agent: AgentNameEnum.ANALYST,
            jobId: String(job.id),
            prompt: [
                'TASK analyse.',
                `Now: ${new Date().toISOString()} (Kyiv = UTC+2). Clips with stats, last 30 days (${dataset.count}):`,
                dataset.text,
                '',
                `CURRENT PLAYBOOK: ${JSON.stringify(playbook)}`,
                `PENDING PROPOSALS (do not repeat): ${pending.map((p) => `«${p.title}»`).join('; ') || '—'}`,
                `REJECTED BY THE HUMAN (do not repeat unless data changed): ${rejected.map((p) => `«${p.title}»${p.decisionComment ? ` — ${p.decisionComment}` : ''}`).join('; ') || '—'}`,
            ].join('\n'),
            model: AGENT_MODEL.ANALYST,
            jsonSchema: ANALYST_SCHEMA,
            maxTurns: 4,
            entityType: 'analytics',
        });

        const created = await this.proposalRepository.createMany(
            output.proposals.slice(0, 3).map((p) => ({
                agentRunId,
                title: p.title,
                text: p.text,
                evidence: { text: p.evidence },
                playbookPatch: p.playbookPatch,
                status: ProposalStatusEnum.PENDING,
            })),
        );

        await this.telegramService.notify(`📊 <b>Analyst</b>\n${escapeHtml(output.summary)}`, { silent: true });
        for (const proposal of created) {
            await this.telegramService.notify(
                `💡 <b>${escapeHtml(proposal.title)}</b>\n${escapeHtml(proposal.text)}\n<i>${escapeHtml(proposal.evidence?.text || '')}</i>`,
                { buttons: [[{ text: '✅ В playbook', data: `idea:approve:${proposal.id}` }, { text: '❌ Нет', data: `idea:reject:${proposal.id}` }]], silent: true },
            );
        }
        return { proposals: created.length };
    }

    @OnEvent(TELEGRAM_EVENT.CALLBACK)
    async onTelegramCallback(event: TelegramCallbackEvent) {
        const match = IDEA_CALLBACK_RE.exec(event.data || '');
        if (!match) return;
        const id = Number(match[2]);
        try {
            if (match[1] === 'approve') await this.proposalService.approve(id);
            else await this.proposalService.reject(id, null);
            await this.telegramService.answerCallback(event.callbackId, match[1] === 'approve' ? 'Добавлено в playbook' : 'Отклонено');
            await this.telegramService.clearButtons(event.messageId);
        } catch (error) {
            const message = error instanceof HttpException ? String(error.getResponse()) : 'ошибка';
            await this.telegramService.answerCallback(event.callbackId, message.startsWith('proposal_wrong_status') ? 'Уже решено' : message);
        }
    }
}
