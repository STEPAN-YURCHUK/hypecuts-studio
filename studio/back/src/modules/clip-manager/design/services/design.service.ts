import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { join } from 'path';
import { RenderService } from 'src/infrastructure/render/services/render.service';
import { AgentRunnerService } from 'src/modules/agent-manager/agent-run/services/agent-runner.service';
import { AgentNameEnum } from 'src/modules/agent-manager/agent-run/enums/agent-name.enum';
import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';
import { DesignRepository } from '../repositories/design.repository';
import { Design, DesignChatMessage } from '../models/design.model';
import { DESIGN_CHAT_SCHEMA, DESIGN_DIR, DESIGN_SAMPLE, DESIGN_SPEC_DOC } from '../constants/design.constants';

const HEX = /^#[0-9a-fA-F]{6}$/;
const clamp = (v: unknown, min: number, max: number, def: number) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : def);

/**
 * Дизайны оболочки клипа: список, копии, правка (форма или чат с агентом), превью-кадр,
 * выбор дизайна для клипа (с вебкой / без).
 */
@Injectable()
export class DesignService {
    private readonly logger = new Logger(DesignService.name);

    constructor(
        private readonly designRepository: DesignRepository,
        private readonly renderService: RenderService,
        private readonly agentRunnerService: AgentRunnerService,
    ) {}

    async list() {
        const [designs, usage] = await Promise.all([this.designRepository.findAll(), this.designRepository.usage()]);
        return designs.map((d) => ({ ...d.toJSON(), needsWebcam: this.needsWebcam(d), usage: usage[d.id] || { clips: 0, targets: 0 } }));
    }

    async findOne(id: number) {
        const design = await this.designRepository.findOne(id);
        if (!design) throw new HttpException('design_not_found', HttpStatus.NOT_FOUND);
        return design;
    }

    async get(id: number) {
        const d = await this.findOne(id);
        return { ...d.toJSON(), needsWebcam: this.needsWebcam(d) };
    }

    /** Новый дизайн — копия существующего (Classic копируется как «панель» с теми же настройками). */
    async create(input: { name: string; fromId?: number }) {
        const base = input.fromId ? await this.findOne(input.fromId) : null;
        return await this.designRepository.create({
            name: input.name.trim(),
            description: base ? `Копия «${base.name}»` : null,
            renderer: 'design',
            spec: base?.renderer === 'design' ? base.spec : {},
            builtin: false,
            defaultFor: null,
            chat: [],
        });
    }

    async update(id: number, input: { name?: string; description?: string | null; spec?: Record<string, any> }) {
        const design = await this.findOne(id);
        if (design.builtin && input.spec) throw new HttpException('design_builtin', HttpStatus.CONFLICT);
        await this.designRepository.update(id, {
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.spec ? { spec: this.sanitize(input.spec) } : {}),
        });
        return await this.get(id);
    }

    /** Встроенный удалить нельзя; клипы и источники с этим дизайном вернутся к дизайну по умолчанию. */
    async remove(id: number) {
        const design = await this.findOne(id);
        if (design.builtin) throw new HttpException('design_builtin', HttpStatus.CONFLICT);
        if (design.defaultFor) throw new HttpException('design_is_default', HttpStatus.CONFLICT);
        await this.designRepository.releaseUsages(id);
        await this.designRepository.destroy(id);
        return { deleted: true };
    }

    async setDefault(id: number, kind: 'webcam' | 'no_webcam') {
        const design = await this.findOne(id);
        if (kind === 'webcam' && !this.needsWebcam(design)) throw new HttpException('design_has_no_webcam', HttpStatus.BAD_REQUEST);
        if (kind === 'no_webcam' && this.needsWebcam(design)) throw new HttpException('design_needs_webcam', HttpStatus.BAD_REQUEST);
        await this.designRepository.clearDefault(kind);
        await this.designRepository.update(id, { defaultFor: kind });
        return await this.list();
    }

    needsWebcam(design: Pick<Design, 'renderer' | 'spec'>) {
        return design.renderer === 'classic' || design.spec?.webcam?.enabled !== false;
    }

    /**
     * Дизайн для нового клипа: свой дизайн источника, если он подходит (вебка есть / нет),
     * иначе дизайн по умолчанию. null — без вебки и подходящего дизайна нет.
     */
    async pickFor(targetDesignId: number | null, hasWebcam: boolean): Promise<Design | null> {
        const own = targetDesignId ? await this.designRepository.findOne(targetDesignId) : null;
        if (own && (hasWebcam || !this.needsWebcam(own))) return own;
        return await this.designRepository.findDefault(hasWebcam ? 'webcam' : 'no_webcam');
    }

    /** Превью: образец (или конкретный клип) в этом дизайне. Кэш по содержимому. */
    async preview(id: number, clipId?: number, draft?: Record<string, any>) {
        const saved = await this.findOne(id);
        // Черновик из редактора (ещё не сохранён) — рисуем его, сам дизайн не трогаем
        const design = draft && saved.renderer === 'design' ? { renderer: saved.renderer, spec: this.sanitize(draft) } : saved;
        const sample = clipId ? await this.clipSample(clipId) : DESIGN_SAMPLE;
        const key = createHash('sha1')
            .update(JSON.stringify([design.renderer, design.spec, sample]))
            .digest('hex')
            .slice(0, 12);
        const out = join(DESIGN_DIR, `${id}_${key}.png`);
        if (existsSync(this.renderService.abs(out))) return this.renderService.abs(out);
        return await this.renderService.designPreview({ renderer: design.renderer, spec: design.spec, ...sample, outPng: out });
    }

    /** «Настрой через чат»: агент получает текущий JSON и просьбу, возвращает новый JSON. */
    /**
     * Чат правит ЧЕРНОВИК: берёт текущий черновик из редактора (или сохранённый дизайн) и возвращает
     * новый — сохраняет человек кнопкой «Сохранить». В базу пишется только переписка.
     */
    async chat(id: number, message: string, draft?: Record<string, any>) {
        const saved = await this.findOne(id);
        const design = { name: saved.name, builtin: saved.builtin, chat: saved.chat, spec: draft ? this.sanitize(draft) : saved.spec };
        if (design.builtin) throw new HttpException('design_builtin', HttpStatus.CONFLICT);
        const history = (design.chat || []).slice(-8).map((m) => `${m.role === 'user' ? 'Human' : 'You'}: ${m.text}`);
        const { output } = await this.agentRunnerService.run<{ spec: Record<string, any>; name: string | null; replyRu: string }>({
            agent: AgentNameEnum.EDITOR,
            useAgentFile: false,
            prompt: [
                'You edit the visual design (the frame around the gameplay) of HypeCuts vertical streamer clips.',
                DESIGN_SPEC_DOC,
                `Current design "${design.name}": ${JSON.stringify(design.spec)}`,
                history.length ? `Conversation so far:\n${history.join('\n')}` : '',
                `Human (Russian): ${message}`,
                'Return the FULL updated JSON. Change only what was asked; keep everything else. If something is impossible with these fields, say so in replyRu and keep the spec.',
            ]
                .filter(Boolean)
                .join('\n\n'),
            model: AGENT_MODEL.EDITOR_QA,
            jsonSchema: DESIGN_CHAT_SCHEMA,
            maxTurns: 2,
            entityType: 'design',
            entityId: id,
        });
        const now = new Date().toISOString();
        const turn: DesignChatMessage[] = [
            { role: 'user', text: message, at: now },
            { role: 'assistant', text: output.replyRu, at: now },
        ];
        const chat = [...(design.chat || []), ...turn].slice(-40);
        await this.designRepository.update(id, { chat });
        return { reply: output.replyRu, spec: this.sanitize(output.spec), name: output.name, chat };
    }

    /** Только известные поля и разумные значения — что бы ни прислал агент или форма. */
    sanitize(spec: Record<string, any>): Record<string, any> {
        const s = spec || {};
        const color = (v: unknown, def: string | null) => (typeof v === 'string' && HEX.test(v) ? v : def);
        const out: Record<string, any> = {
            layout: ['full', 'stack', 'float'].includes(s.layout) ? s.layout : 'panel',
            accent: color(s.accent, '#C8FF2E'),
            background: {
                type: ['grid', 'solid', 'gradient', 'blur'].includes(s.background?.type) ? s.background.type : 'grid',
                color: color(s.background?.color, '#0A0C0A'),
                color2: color(s.background?.color2, '#14261A'),
                glow: s.background?.glow !== false,
            },
            panel: { height: clamp(s.panel?.height, 360, 900, 628) },
            hook: {
                color: color(s.hook?.color, '#FFFFFF'),
                color2: color(s.hook?.color2, null),
                size: clamp(s.hook?.size, 48, 110, 84),
                italic: s.hook?.italic !== false,
                decor: s.hook?.decor !== false,
                second: s.hook?.second !== false,
                stroke: clamp(s.hook?.stroke, 0, 16, 8),
                strokeColor: color(s.hook?.strokeColor, '#000000'),
                seconds: clamp(s.hook?.seconds, 0, 60, 0),
            },
            pills: {
                show: s.pills?.show !== false,
                items: (Array.isArray(s.pills?.items) ? s.pills.items : [{ text: 'DAILY CLIPS', style: 'pink' }, { text: '{platform}', style: 'outline' }, { text: '{game}', style: 'accent' }])
                    .slice(0, 4)
                    .map((it) => ({ text: String(it?.text || '').slice(0, 24), style: ['pink', 'outline', 'accent', 'solid'].includes(it?.style) ? it.style : 'outline' }))
                    .filter((it) => it.text),
            },
            webcam: {
                enabled: s.webcam?.enabled !== false,
                position: ['left', 'right', 'center'].includes(s.webcam?.position) ? s.webcam.position : 'left',
                scale: clamp(s.webcam?.scale, 0.6, 1.5, 1),
                radius: clamp(s.webcam?.radius, 0, 60, 14),
                border: s.webcam?.border !== false,
                height: clamp(s.webcam?.height, 480, 860, 640),
                width: clamp(s.webcam?.width, 600, 1040, 960),
                y: clamp(s.webcam?.y, 60, 500, 150),
                borderColor: color(s.webcam?.borderColor, '#FFFFFF'),
            },
            info: { show: s.info?.show !== false },
            // Врезки HUD игры: кусок исходника 1920x1080 (src "x:y:w:h") поверх кадра в (x, y) с масштабом
            hud: (Array.isArray(s.hud) ? s.hud : [])
                .filter((h) => h && typeof h.src === 'string' && /^\d+:\d+:\d+:\d+$/.test(h.src))
                .slice(0, 4)
                .map((h) => ({
                    name: String(h.name || 'hud').slice(0, 24),
                    src: h.src,
                    anchor: h.anchor === 'card' ? 'card' : undefined,
                    x: clamp(h.x, 0, 1000, 24),
                    y: h.anchor === 'card' ? clamp(h.y, -700, 700, -100) : clamp(h.y, 0, 1880, 1200),
                    scale: clamp(h.scale, 0.5, 3, 1.4),
                    radius: clamp(h.radius, 0, 40, 14),
                    border: h.border === true,
                    borderColor: color(h.borderColor, null) ?? undefined,
                    dim: h.dim !== false,
                })),
            // Поправки врезок под стримера: { "DiazBiffle": { "hp": "x:y:w:h" } }
            hudByStreamer: Object.fromEntries(
                Object.entries(s.hudByStreamer && typeof s.hudByStreamer === 'object' ? s.hudByStreamer : {})
                    .slice(0, 50)
                    .map(([name, v]) => [
                        String(name).slice(0, 40),
                        Object.fromEntries(Object.entries(v && typeof v === 'object' ? (v as object) : {}).filter(([, src]) => typeof src === 'string' && /^\d+:\d+:\d+:\d+$/.test(src))),
                    ]),
            ),
            gameplay: { cropWidth: clamp(s.gameplay?.cropWidth, 600, 1400, 950), offsetX: clamp(s.gameplay?.offsetX, -600, 600, 0), grade: s.gameplay?.grade === true },
            subtitles: {
                show: s.subtitles?.show !== false,
                y: typeof s.subtitles?.y === 'number' ? clamp(s.subtitles.y, 300, 1800, 1560) : null,
                size: clamp(s.subtitles?.size, 50, 120, 86),
                highlight: color(s.subtitles?.highlight, null),
                italic: s.subtitles?.italic !== false,
            },
            killCounter: { show: s.killCounter?.show !== false },
            bottomLine: s.bottomLine !== false,
        };
        return out;
    }

    private async clipSample(clipId: number) {
        const c = await this.designRepository.clipSample(clipId);
        if (!c?.local_path) throw new HttpException('clip_has_no_source', HttpStatus.BAD_REQUEST);
        return {
            sourcePath: c.local_path,
            atSec: (c.start_sec || 0) + 2,
            hook1: c.hook1 || 'HOOK',
            hook2: c.hook2 || '',
            streamer: c.streamer || 'HypeCuts',
            streamerUrl: c.meta?.streamerUrl || '',
            game: c.game || 'WARZONE',
            platformPill: c.meta?.platformPill || null,
            cam: c.meta?.layout?.cam || DESIGN_SAMPLE.cam,
            delogo: c.meta?.layout?.delogo || (c.meta?.layout ? 'none' : DESIGN_SAMPLE.delogo),
        };
    }
}
