import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { join } from 'path';
import { AGENT_MODEL } from 'src/modules/agent-manager/agent-run/constants/agent-models.constants';

/**
 * Как агент Publisher достаёт Posty.
 * - connector: коннектор claude.ai — нужен весь user-контекст (~15K токенов на ход);
 * - standalone: свой MCP-сервер из mcp/posty.mcp.json, strict, без user settings (~6.5K).
 *   Требует разовой OAuth-авторизации (см. README в mcp/).
 */
@Injectable()
export class PostyMcpService {
    readonly mode: 'connector' | 'standalone';
    readonly configPath: string;

    constructor(private readonly configService: ConfigService) {
        this.mode = configService.get<string>('POSTY_MCP_MODE') === 'standalone' ? 'standalone' : 'connector';
        this.configPath = join(configService.get<string>('HYPECUTS_HOME'), 'studio/back/mcp/posty.mcp.json');
    }

    /** Полное имя инструмента: `list_posts` → `mcp__posty__list_posts` / `mcp__claude_ai_posty__list_posts`. */
    tool(name: string) {
        return this.mode === 'standalone' ? `mcp__posty__${name}` : `mcp__claude_ai_posty__${name}`;
    }

    /** Опции запуска claude для Posty: mcp-режим + разрешённые инструменты. */
    options(tools: string[]) {
        // Вызовы Posty — механика по готовому JSON: Haiku
        const model = AGENT_MODEL.PUBLISHER;
        return this.mode === 'standalone'
            ? { mcp: 'posty' as const, mcpConfigPath: this.configPath, allowedTools: tools.map((t) => this.tool(t)), model }
            : { mcp: 'connectors' as const, allowedTools: tools.map((t) => this.tool(t)), model };
    }
}
