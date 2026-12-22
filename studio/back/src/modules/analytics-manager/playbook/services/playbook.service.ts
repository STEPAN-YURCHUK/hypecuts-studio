import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { writeFile } from 'fs/promises';
import { join } from 'path';
import { Transaction } from 'sequelize';
import { PlaybookRepository } from '../repositories/playbook.repository';
import { PLAYBOOK_FILE, PLAYBOOK_KEYS, PLAYBOOK_PLATFORMS, PlaybookKey } from '../constants/playbook.constants';
import { PlatformRule, PlatformRules } from '../types/platform-rules.type';

const SLOT_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Одобренные человеком правила. Читают Editor, Scout и планировщик; Analyst предлагает изменения. */
@Injectable()
export class PlaybookService implements OnApplicationBootstrap {
    private readonly logger = new Logger(PlaybookService.name);

    constructor(
        private readonly configService: ConfigService,
        private readonly playbookRepository: PlaybookRepository,
    ) {}

    async onApplicationBootstrap() {
        await this.writeFile();
    }

    async all(): Promise<Record<string, any>> {
        const rows = await this.playbookRepository.findAll();
        return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    }

    async entries() {
        return await this.playbookRepository.findAll();
    }

    /** Правила для промпта агента; пустая строка, если правил нет. */
    async rulesFor(agent: 'editor' | 'scout'): Promise<string> {
        const entry = await this.playbookRepository.findOne(`${agent}_rules`);
        const rules: string[] = Array.isArray(entry?.value) ? entry.value : [];
        return rules.length ? `PLAYBOOK (rules approved by the human from analytics — follow them):\n${rules.map((r) => `- ${r}`).join('\n')}` : '';
    }

    /** Слоты из playbook, если там валидный список; иначе null — планировщик берёт свои. */
    async publishSlots(): Promise<string[] | null> {
        const entry = await this.playbookRepository.findOne('publish_slots');
        const slots = Array.isArray(entry?.value) ? entry.value.filter((s) => SLOT_RE.test(s)) : [];
        return slots.length >= 1 && slots.length <= 10 ? [...new Set<string>(slots)].sort() : null;
    }

    /** Правила по площадкам из playbook — только валидные поля; пустой объект, если правил нет. */
    async platformRules(): Promise<PlatformRules> {
        const entry = await this.playbookRepository.findOne('platform_rules');
        return PlaybookService.cleanPlatformRules(entry?.value);
    }

    /** Отбросить мусор из правил площадок (их пишет LLM). */
    static cleanPlatformRules(value: unknown): PlatformRules {
        const result: PlatformRules = {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
        for (const platform of PLAYBOOK_PLATFORMS) {
            const raw = (value as Record<string, any>)[platform];
            if (!raw || typeof raw !== 'object') continue;
            const rule: PlatformRule = {};
            if (Number.isInteger(raw.maxPerDay) && raw.maxPerDay >= 0 && raw.maxPerDay <= 10) rule.maxPerDay = raw.maxPerDay;
            if (Array.isArray(raw.slots)) {
                const slots = raw.slots.filter((s: unknown) => typeof s === 'string' && SLOT_RE.test(s));
                if (slots.length) rule.slots = [...new Set<string>(slots)].sort();
            }
            if (Array.isArray(raw.excludeStreamers)) {
                const names = raw.excludeStreamers.filter((s: unknown) => typeof s === 'string' && s.trim()).map((s: string) => s.trim());
                if (names.length) rule.excludeStreamers = [...new Set<string>(names)];
            }
            if (typeof raw.allowCampaigns === 'boolean') rule.allowCampaigns = raw.allowCampaigns;
            if (Object.keys(rule).length) result[platform] = rule;
        }
        return result;
    }

    /**
     * Применить патч одобренной идеи. Правила (массивы) ДОБАВЛЯЮТСЯ к существующим без дублей,
     * слоты и заметки заменяются, правила площадок заменяются по каждой площадке из патча
     * (площадка с пустым объектом — правило снимается). Неизвестные ключи игнорируются.
     */
    async apply(patch: Record<string, any>, proposalId: number, transaction?: Transaction) {
        for (const [key, value] of Object.entries(patch || {})) {
            if (!PLAYBOOK_KEYS.includes(key as PlaybookKey) || value == null) continue;
            let next = value;
            if (key === 'editor_rules' || key === 'scout_rules') {
                const current = ((await this.playbookRepository.findOne(key))?.value as string[]) || [];
                next = [...new Set([...current, ...(Array.isArray(value) ? value : [value])].map(String))];
            }
            if (key === 'platform_rules') {
                const current = PlaybookService.cleanPlatformRules((await this.playbookRepository.findOne(key))?.value);
                const incoming = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
                const merged: Record<string, unknown> = { ...current };
                for (const platform of PLAYBOOK_PLATFORMS) if (platform in incoming) merged[platform] = incoming[platform];
                next = PlaybookService.cleanPlatformRules(merged);
            }
            await this.playbookRepository.upsert(key, next, proposalId, transaction);
        }
    }

    async writeFile() {
        const path = join(this.configService.get<string>('HYPECUTS_HOME'), PLAYBOOK_FILE);
        await writeFile(path, JSON.stringify({ updatedAt: new Date(), ...(await this.all()) }, null, 2));
    }
}
