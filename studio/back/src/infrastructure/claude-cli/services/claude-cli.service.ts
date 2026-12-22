import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChildProcess, spawn, spawnSync } from 'child_process';
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';
import { getClaudeCliConfig } from 'src/config/claude-cli.config';
import { ClaudeCliConfig } from '../types/claude-cli-config.type';
import { ClaudeRunOptions } from '../types/claude-run-options.type';
import { AgentStep } from '../types/agent-step.type';
import { ClaudeRateLimit, ClaudeRunResult } from '../types/claude-run-result.type';
import {
    CLAUDE_ENV_BLOCKED_PREFIXES,
    CLAUDE_ENV_BLOCKLIST,
    CLAUDE_KILL_GRACE_MS,
    CLAUDE_PROCESS_MARKER,
} from '../constants/claude-cli.constants';

/**
 * Запуск Claude Code в режиме `-p` по подписке. Только механика процесса: аргументы, env,
 * таймаут, разбор JSON. Записью в agent_runs занимается AgentRunnerService.
 *
 * Контекст урезан флагами (замер 11.11: без них ~120K токенов на запуск):
 * - `--disable-slash-commands` — без списка скиллов, `--tools` — только нужные встроенные;
 * - mcp=none: `--setting-sources project` + пустой strict MCP — ~6K, CLAUDE.md и .claude/agents на месте;
 * - mcp=connectors: claude.ai-коннекторы (Posty) живут только с user settings, поэтому их
 *   оставляем, но выключаем все плагины пользователя (хуки claude-mem/caveman не должны
 *   срабатывать на агентах) и добавляем ToolSearch — MCP-инструменты отложенные.
 */
@Injectable()
export class ClaudeCliService implements OnApplicationBootstrap, OnApplicationShutdown {
    private readonly logger = new Logger(ClaudeCliService.name);
    private readonly config: ClaudeCliConfig;
    private readonly children = new Set<ChildProcess>();

    constructor(private readonly configService: ConfigService) {
        this.config = getClaudeCliConfig(configService);
    }

    async run(options: ClaudeRunOptions): Promise<ClaudeRunResult> {
        const sessionId = options.resumeSessionId ? null : options.sessionId || randomUUID();
        const args = this.buildArgs(options, sessionId);
        const timeoutMs = options.timeoutMs || this.config.timeoutMs;
        const startedAt = Date.now();

        const child = spawn(this.config.bin, args, {
            cwd: this.config.cwd,
            env: this.buildEnv(),
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        this.children.add(child);

        // Промпт через stdin: длинные транскрипты не упираются в лимит длины argv
        child.stdin.end(options.prompt);

        let stdout = '';
        let stderr = '';
        let pending = '';
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
            if (!options.onStep) return;
            // Построчно: каждая строка stream-json — событие; шаги отдаём сразу, пока агент работает
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop();
            for (const line of lines) {
                for (const step of this.stepsOf(line, startedAt)) {
                    try {
                        options.onStep(step);
                    } catch {
                        // прогресс не должен ронять запуск
                    }
                }
            }
        });
        child.stderr.on('data', (chunk) => (stderr += chunk));

        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            this.kill(child);
        }, timeoutMs);

        const exitCode = await new Promise<number | null>((resolve) => {
            child.on('error', (error) => {
                stderr += `\nspawn error: ${error.message}`;
                resolve(null);
            });
            child.on('close', (code) => resolve(code));
        });
        clearTimeout(timer);
        this.children.delete(child);

        return this.parse({
            stdout,
            stderr,
            exitCode,
            timedOut,
            durationMs: Date.now() - startedAt,
            fallbackSessionId: sessionId || options.resumeSessionId,
        });
    }

    onApplicationBootstrap() {
        // Якорь на начало argv: только сам процесс claude, не shell, в чьей строке встретилась метка.
        // pkill: 0 — кого-то убили, 1 — некого
        const { status } = spawnSync('pkill', ['-f', `^[^ ]*claude -p --name ${CLAUDE_PROCESS_MARKER}-`]);
        if (status === 0) {
            this.logger.warn('killed orphaned claude process(es) left from previous backend run');
        }
    }

    onApplicationShutdown() {
        for (const child of this.children) {
            this.kill(child);
        }
    }

    private buildArgs(options: ClaudeRunOptions, sessionId: string | null): string[] {
        const tools = [...(options.tools || [])];
        const args = [
            '-p',
            '--name', `${CLAUDE_PROCESS_MARKER}-${options.agent || 'adhoc'}`,
            // stream-json: кроме итога приходит rate_limit_event — реальная загрузка подписки
            '--output-format', 'stream-json',
            '--verbose',
            '--disable-slash-commands',
            // Всё, чего нет в allowedTools, молча запрещено — без интерактивных вопросов
            '--permission-mode', 'dontAsk',
        ];
        if (options.mcp === 'connectors') {
            if (!tools.includes('ToolSearch')) tools.push('ToolSearch');
            args.push('--settings', JSON.stringify({ enabledPlugins: this.disabledUserPlugins() }));
        } else if (options.mcp === 'posty') {
            if (!tools.includes('ToolSearch')) tools.push('ToolSearch');
            args.push('--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', options.mcpConfigPath);
        } else {
            args.push('--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}');
        }
        args.push('--tools', tools.join(','));
        if (options.allowedTools?.length) {
            args.push('--allowedTools', options.allowedTools.join(','));
        }
        if (options.agent) {
            args.push('--agent', options.agent);
        }
        if (options.jsonSchema) {
            args.push('--json-schema', JSON.stringify(options.jsonSchema));
        }
        if (options.maxTurns) {
            args.push('--max-turns', String(options.maxTurns));
        }
        if (options.model) {
            args.push('--model', options.model);
        }
        if (options.resumeSessionId) {
            args.push('--resume', options.resumeSessionId);
        } else {
            args.push('--session-id', sessionId);
        }
        return args;
    }

    /** Все плагины из ~/.claude/settings.json → false. Читаем каждый раз: список мог поменяться. */
    private disabledUserPlugins(): Record<string, boolean> {
        try {
            const settings = JSON.parse(readFileSync(join(homedir(), '.claude', 'settings.json'), 'utf8'));
            return Object.fromEntries(Object.keys(settings.enabledPlugins || {}).map((name) => [name, false]));
        } catch {
            return {};
        }
    }

    private buildEnv(): NodeJS.ProcessEnv {
        const env: NodeJS.ProcessEnv = {};
        for (const [key, value] of Object.entries(process.env)) {
            if (CLAUDE_ENV_BLOCKLIST.includes(key)) continue;
            if (CLAUDE_ENV_BLOCKED_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
            env[key] = value;
        }
        return env;
    }

    private kill(child: ChildProcess) {
        if (child.exitCode !== null) return;
        child.kill('SIGTERM');
        setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), CLAUDE_KILL_GRACE_MS).unref();
    }

    private parse(raw: {
        stdout: string;
        stderr: string;
        exitCode: number | null;
        timedOut: boolean;
        durationMs: number;
        fallbackSessionId: string;
    }): ClaudeRunResult {
        const base: ClaudeRunResult = {
            sessionId: raw.fallbackSessionId,
            isError: true,
            result: null,
            structuredOutput: null,
            usage: null,
            costUsd: null,
            numTurns: null,
            durationMs: raw.durationMs,
            permissionDenials: [],
            rateLimit: null,
            model: null,
            exitCode: raw.exitCode,
            timedOut: raw.timedOut,
            stdout: raw.stdout,
            stderr: raw.stderr,
        };

        // stream-json: по объекту на строку; нужны rate_limit_event и финальный result
        let data: any = null;
        let rateLimit: ClaudeRateLimit | null = null;
        let model: string | null = null;
        for (const line of raw.stdout.split('\n')) {
            if (!line.trim()) continue;
            let event: any;
            try {
                event = JSON.parse(line);
            } catch {
                continue;
            }
            if (event.type === 'rate_limit_event' && event.rate_limit_info) rateLimit = this.parseRateLimit(event.rate_limit_info);
            if (event.type === 'result') data = event;
            if (event.type === 'system' && event.subtype === 'init' && event.model) model = event.model;
        }
        if (!data) {
            if (raw.stdout.trim()) this.logger.warn(`claude stream has no result: ${raw.stdout.trim().slice(-200)}`);
            return { ...base, rateLimit, model };
        }
        model = model || Object.keys(data.modelUsage || {})[0] || null;

        {
            return {
                ...base,
                rateLimit,
                model,
                sessionId: data.session_id || base.sessionId,
                isError: Boolean(data.is_error) || raw.timedOut || raw.exitCode !== 0,
                result: data.result ?? null,
                structuredOutput: data.structured_output ?? null,
                usage: data.usage ?? null,
                costUsd: data.total_cost_usd ?? null,
                numTurns: data.num_turns ?? null,
                permissionDenials: data.permission_denials || [],
            };
        }
    }

    /** Событие stream-json → шаги: tool_use и текст ассистента (картинки и результаты инструментов не храним). */
    private stepsOf(line: string, startedAt: number): AgentStep[] {
        let event: any;
        try {
            event = JSON.parse(line);
        } catch {
            return [];
        }
        if (event.type !== 'assistant' || !Array.isArray(event.message?.content)) return [];
        const t = Math.round((Date.now() - startedAt) / 100) / 10;
        const steps: AgentStep[] = [];
        for (const part of event.message.content) {
            if (part.type === 'tool_use') {
                if (part.name === 'StructuredOutput') {
                    steps.push({ t, kind: 'tool', tool: 'answer', text: 'отдал итоговое решение' });
                    continue;
                }
                const input = part.input || {};
                const detail = input.file_path ? String(input.file_path).split('/').slice(-2).join('/') : input.query || input.command || input.pattern || JSON.stringify(input);
                steps.push({ t, kind: 'tool', tool: part.name, text: String(detail).slice(0, 200) });
            } else if (part.type === 'text' && part.text?.trim()) {
                steps.push({ t, kind: 'text', text: part.text.trim().slice(0, 400) });
            }
        }
        return steps;
    }

    private parseRateLimit(info: any): ClaudeRateLimit {
        const window = (w: any) =>
            w ? { utilization: Number(w.utilization ?? 0), resetsAt: w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : null } : null;
        return {
            status: info.status,
            fiveHour: window(info.unifiedWindows?.five_hour),
            sevenDay: window(info.unifiedWindows?.seven_day),
            capturedAt: new Date().toISOString(),
        };
    }
}
