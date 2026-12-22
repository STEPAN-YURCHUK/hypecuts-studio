import { AgentStep } from './agent-step.type';

export type ClaudeRunOptions = {
    prompt: string;
    /** Имя агента из .claude/agents/<agent>.md. */
    agent?: string;
    /** JSON Schema ответа — CLI вернёт structured_output уже провалидированным. */
    jsonSchema?: Record<string, any>;
    /** Встроенные инструменты, которые вообще видит модель (`--tools`). Пусто — никаких. */
    tools?: string[];
    /** Что можно вызывать без спроса (`--allowedTools`), в т.ч. MCP: `mcp__claude_ai_posty__create_post`. */
    allowedTools?: string[];
    /** Новый запуск: фиксированный id сессии, чтобы потом продолжить её через resume. */
    sessionId?: string;
    /** Продолжение прошлой сессии (переделка клипа после отказа). */
    resumeSessionId?: string;
    /**
     * none — только настройки проекта, без MCP (~6K токенов контекста).
     * connectors — нужны claude.ai-коннекторы (Posty): грузятся user settings, но все плагины
     * выключаются, а MCP-инструменты подтягиваются через ToolSearch (~15K на ход).
     * posty — только свой MCP-сервер Posty (strict), без user settings (~6.5K).
     */
    mcp?: 'none' | 'connectors' | 'posty';
    /** Для mcp=posty: путь к mcp-конфигу со своим сервером Posty. */
    mcpConfigPath?: string;
    maxTurns?: number;
    model?: string;
    timeoutMs?: number;
    /** Вызывается на каждый шаг агента по ходу работы (живой прогресс). */
    onStep?: (step: AgentStep) => void;
};
