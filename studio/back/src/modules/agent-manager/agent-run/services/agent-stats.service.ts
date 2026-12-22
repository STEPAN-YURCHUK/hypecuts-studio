import { Injectable, OnModuleInit } from '@nestjs/common';
import { CronTime } from 'cron';
import { AgentJobRegistryService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-job-registry.service';
import { AgentQueueService } from 'src/infrastructure/queue-manager/agent-queue/services/agent-queue.service';
import { MechQueueService } from 'src/infrastructure/queue-manager/mech-queue/services/mech-queue.service';
import { MECH_JOB_OWNER } from 'src/infrastructure/queue-manager/mech-queue/constants/mech-queue.constants';
import { AGENT_JOB, AGENT_JOB_OWNER } from 'src/infrastructure/queue-manager/agent-queue/constants/agent-queue.constants';
import { AgentRunRepository } from '../repositories/agent-run.repository';
import { AgentRunnerService } from './agent-runner.service';
import { AgentNameEnum } from '../enums/agent-name.enum';
import { AGENT_MODEL_TASKS } from '../constants/agent-models.constants';

const AGENTS = [AgentNameEnum.SCOUT, AgentNameEnum.EDITOR, AgentNameEnum.PUBLISHER, AgentNameEnum.ANALYST, AgentNameEnum.GUARDIAN];

/** Расписания (те же выражения, что в @Cron сервисов) — для «следующий запуск». */
const SCHEDULES: Partial<Record<AgentNameEnum, { cron: string; tz?: string; label: string }>> = {
    [AgentNameEnum.SCOUT]: { cron: '0 10,18 * * *', tz: 'Europe/Kiev', label: '10:00 и 18:00 по Киеву' },
    [AgentNameEnum.ANALYST]: { cron: '45 */6 * * *', label: 'каждые 6 часов' },
    [AgentNameEnum.GUARDIAN]: { cron: '*/15 * * * *', label: 'проверки кодом каждые 15 мин, Claude — только при аномалии' },
};

const TRIGGERS: Record<string, string> = {
    [AgentNameEnum.EDITOR]: 'по кандидатам от Scout и по ❌ модератора',
    [AgentNameEnum.PUBLISHER]: 'по одобрению клипа и после каждого слота',
};

/** Сводка для страницы «Агенты»: кто работает, очередь, токены, лимиты подписки. */
@Injectable()
export class AgentStatsService implements OnModuleInit {
    constructor(
        private readonly agentRunRepository: AgentRunRepository,
        private readonly agentQueueService: AgentQueueService,
        private readonly agentJobRegistryService: AgentJobRegistryService,
        private readonly agentRunnerService: AgentRunnerService,
        private readonly mechQueueService: MechQueueService,
    ) {}

    onModuleInit() {
        this.agentJobRegistryService.register(AGENT_JOB.USAGE_PROBE, (_data, job) =>
            this.agentRunnerService.run({
                agent: AgentNameEnum.SYSTEM,
                useAgentFile: false,
                jobId: String(job.id),
                prompt: 'Reply with just OK.',
                maxTurns: 1,
                model: 'haiku',
            }),
        );
    }

    /** Самый дешёвый запуск, чтобы получить свежий rate_limit_event. Идёт через общую очередь. */
    async probe() {
        const job = await this.agentQueueService.enqueue(AGENT_JOB.USAGE_PROBE, {}, { jobId: `usage-probe-${Math.floor(Date.now() / 60_000)}`, attempts: 1, priority: 1 });
        return { jobId: job.id };
    }

    async stats() {
        const now = Date.now();
        const [day, week, fiveHours, { running, last }, pending, latest] = await Promise.all([
            this.agentRunRepository.statsSince(new Date(now - 24 * 3600_000)),
            this.agentRunRepository.statsSince(new Date(now - 7 * 24 * 3600_000)),
            this.agentRunRepository.statsSince(new Date(now - 5 * 3600_000)),
            this.agentRunRepository.runningAndLast(),
            this.agentQueueService.pending(),
            this.agentRunRepository.latestRateLimit(),
        ]);
        const mech = await this.mechQueueService.pending().catch(() => []);
        const models = await this.agentRunRepository.modelsSince(new Date(now - 7 * 24 * 3600_000));

        const sum = (stats: Record<string, { inputTokens: number; outputTokens: number; runs: number }>) =>
            Object.values(stats).reduce((acc, s) => ({ inputTokens: acc.inputTokens + s.inputTokens, outputTokens: acc.outputTokens + s.outputTokens, runs: acc.runs + s.runs }), { inputTokens: 0, outputTokens: 0, runs: 0 });

        const agents = AGENTS.map((agent) => {
            const current = running.find((r) => r.agent === agent);
            const jobs = pending.filter((j) => AGENT_JOB_OWNER[j.name] === agent);
            const schedule = SCHEDULES[agent];
            // Фоновая работа агента без Claude: скачивание, рендер, сабмит
            const background = mech
                .filter((j) => MECH_JOB_OWNER[j.name]?.agent === agent && (j.state === 'active' || j.state === 'waiting'))
                .map((j) => {
                    const owner = MECH_JOB_OWNER[j.name];
                    const id = owner.entity ? j.data?.[owner.entity] : null;
                    return { name: j.name, label: owner.label, state: j.state, entity: id ? `${owner.entity === 'runId' ? 'поиск' : owner.entity === 'postId' ? 'пост' : owner.entity === 'offerId' ? 'кампания' : 'клип'} #${id}` : null, startedAt: j.processedOn };
                })
                .sort((a, b) => (a.state === 'active' ? -1 : 1) - (b.state === 'active' ? -1 : 1));
            return {
                agent,
                state: current ? 'running' : background.some((b) => b.state === 'active') ? 'background' : jobs.some((j) => j.state === 'waiting' || j.state === 'active') || background.length ? 'queued' : 'idle',
                background,
                running: current
                    ? { id: current.id, task: current.prompt.split('\n')[0].slice(0, 140), startedAt: current.startedAt, entityType: current.entityType, entityId: current.entityId, model: current.model }
                    : null,
                queue: {
                    waiting: jobs.filter((j) => j.state === 'waiting').length,
                    delayed: jobs.filter((j) => j.state === 'delayed').length,
                    next: jobs
                        .filter((j) => j.state !== 'active')
                        .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
                        .slice(0, 3)
                        .map((j) => ({ name: j.name, runAt: j.runAt, state: j.state })),
                },
                last: last.find((l) => l.agent === agent) || null,
                // Настроено по задачам + чем реально работал за 7 дней
                modelTasks: AGENT_MODEL_TASKS[agent] || [],
                models: models.filter((m) => m.agent === agent).map((m) => ({ model: m.model, runs: m.runs })),
                day: day[agent] || null,
                week: week[agent] || null,
                schedule: schedule
                    ? { label: schedule.label, nextAt: new CronTime(schedule.cron, schedule.tz).sendAt().toJSDate() }
                    : { label: TRIGGERS[agent], nextAt: null },
            };
        });

        return {
            subscription: latest ? { ...latest.rateLimit, capturedAt: latest.finishedAt } : null,
            studio: { fiveHours: sum(fiveHours), day: sum(day), week: sum(week) },
            agents,
        };
    }
}
