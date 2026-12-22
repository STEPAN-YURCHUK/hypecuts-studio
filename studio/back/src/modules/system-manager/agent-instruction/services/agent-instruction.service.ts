import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClaudeCliService } from 'src/infrastructure/claude-cli/services/claude-cli.service';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'fs/promises';
import { join } from 'path';
import {
    AGENT_INSTRUCTION_HISTORY_MAX,
    AGENT_INSTRUCTION_LABEL,
    AGENT_INSTRUCTION_NAMES,
    AgentInstructionName,
} from '../constants/agent-instruction.constants';

/**
 * Инструкции агентов (.claude/agents/<name>.md) — чтение и правка с дашборда.
 * Шапку (name/description/model) не трогаем: правится только текст. Перед каждой записью старая
 * версия уходит в studio/.data/agent-history/<name>/ — можно откатить. Агенты читают файл на каждом
 * запуске, так что правка действует со следующего запуска без перезапуска бэка.
 */
@Injectable()
export class AgentInstructionService {
    private readonly home: string;

    constructor(
        configService: ConfigService,
        private readonly claudeCliService: ClaudeCliService,
    ) {
        this.home = configService.get<string>('HYPECUTS_HOME');
    }

    async list() {
        return await Promise.all(
            AGENT_INSTRUCTION_NAMES.map(async (name) => {
                const { head, body, updatedAt } = await this.read(name);
                return { name, label: AGENT_INSTRUCTION_LABEL[name], model: head.model || null, description: head.description || '', size: body.length, updatedAt };
            }),
        );
    }

    async get(name: string) {
        const agent = this.assertName(name);
        const { head, body, updatedAt } = await this.read(agent);
        return { name: agent, label: AGENT_INSTRUCTION_LABEL[agent], model: head.model || null, description: head.description || '', body, updatedAt, versions: await this.versions(agent) };
    }

    async update(name: string, body: string, baseUpdatedAt?: string) {
        const agent = this.assertName(name);
        const current = await this.read(agent);
        if (baseUpdatedAt && new Date(baseUpdatedAt).getTime() !== new Date(current.updatedAt).getTime()) {
            throw new HttpException('agent_instruction_changed', HttpStatus.CONFLICT);
        }
        if (current.body.trim() === body.trim()) return await this.get(agent);
        await this.backup(agent, current.raw);
        await writeFile(this.file(agent), `${current.headRaw}${body.trim()}\n`);
        return await this.get(agent);
    }

    async version(name: string, id: string) {
        const agent = this.assertName(name);
        const raw = await readFile(this.versionFile(agent, id), 'utf8').catch(() => {
            throw new HttpException('agent_instruction_version_not_found', HttpStatus.NOT_FOUND);
        });
        return { id, body: this.split(raw).body };
    }

    /** Откат = запись старого текста как новой версии (текущая тоже уходит в историю). */
    async restore(name: string, id: string) {
        const { body } = await this.version(name, id);
        return await this.update(name, body);
    }

    /**
     * Русский перевод для чтения (файл не меняется). Кэш по времени правки файла — переводим заново
     * только после изменений. Мимо очереди агентов: короткий запуск Haiku без инструментов.
     */
    async translate(name: string) {
        const agent = this.assertName(name);
        const { body, updatedAt } = await this.read(agent);
        const cache = join(this.home, 'studio', '.data', 'agent-history', agent, `ru-${new Date(updatedAt).getTime()}.md`);
        const cached = await readFile(cache, 'utf8').catch(() => null);
        if (cached) return { body: cached, updatedAt };
        const result = await this.claudeCliService.run({
            prompt: [
                'Translate this instruction for an AI agent from English to Russian for a human reader.',
                'Keep the markdown structure, lists, code, field names in `backticks`, JSON keys and quoted examples of English hooks/captions unchanged.',
                'Output ONLY the translated markdown, nothing else.',
                '',
                body,
            ].join('\n'),
            model: 'haiku',
            tools: [],
            maxTurns: 1,
            timeoutMs: 180_000,
        });
        if (result.isError || !result.result) throw new HttpException('agent_instruction_translate_failed', HttpStatus.BAD_GATEWAY);
        await mkdir(join(cache, '..'), { recursive: true });
        await writeFile(cache, result.result);
        return { body: result.result, updatedAt };
    }

    // ---------------------------------------------------------------- helpers

    private assertName(name: string): AgentInstructionName {
        if (!(AGENT_INSTRUCTION_NAMES as readonly string[]).includes(name)) throw new HttpException('agent_unknown', HttpStatus.NOT_FOUND);
        return name as AgentInstructionName;
    }

    private file(name: AgentInstructionName) {
        return join(this.home, '.claude', 'agents', `${name}.md`);
    }

    private historyDir(name: AgentInstructionName) {
        return join(this.home, 'studio', '.data', 'agent-history', name);
    }

    private versionFile(name: AgentInstructionName, id: string) {
        if (!/^\d{13}$/.test(id)) throw new HttpException('agent_instruction_version_not_found', HttpStatus.NOT_FOUND);
        return join(this.historyDir(name), `${id}.md`);
    }

    private async read(name: AgentInstructionName) {
        const raw = await readFile(this.file(name), 'utf8');
        const { headRaw, head, body } = this.split(raw);
        return { raw, headRaw, head, body, updatedAt: (await stat(this.file(name))).mtime.toISOString() };
    }

    /** `---\nname: …\n---\n` + текст. */
    private split(raw: string) {
        const m = /^---\n([\s\S]*?)\n---\n+/.exec(raw);
        const headRaw = m ? m[0] : '';
        const head: Record<string, string> = {};
        for (const line of (m?.[1] || '').split('\n')) {
            const i = line.indexOf(':');
            if (i > 0) head[line.slice(0, i).trim()] = line.slice(i + 1).trim();
        }
        return { headRaw, head, body: raw.slice(headRaw.length).trim() };
    }

    private async backup(name: AgentInstructionName, raw: string) {
        const dir = this.historyDir(name);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, `${Date.now()}.md`), raw);
        const files = (await readdir(dir)).filter((f) => /^\d{13}\.md$/.test(f)).sort();
        for (const old of files.slice(0, Math.max(0, files.length - AGENT_INSTRUCTION_HISTORY_MAX))) await rm(join(dir, old), { force: true });
    }

    private async versions(name: AgentInstructionName) {
        const files = await readdir(this.historyDir(name)).catch(() => [] as string[]);
        return files
            .filter((f) => /^\d{13}\.md$/.test(f))
            .sort()
            .reverse()
            .map((f) => ({ id: f.slice(0, 13), savedAt: new Date(Number(f.slice(0, 13))).toISOString() }));
    }
}
