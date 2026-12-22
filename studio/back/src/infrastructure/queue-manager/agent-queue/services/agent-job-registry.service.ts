import { Injectable } from '@nestjs/common';
import { AgentJobHandler } from '../types/agent-job-handler.type';

/**
 * Обработчики джоб регистрируются модулями сами (в onModuleInit), поэтому очередь
 * не импортирует ни clip-manager, ни publishing-manager — циклов нет.
 */
@Injectable()
export class AgentJobRegistryService {
    private readonly handlers = new Map<string, AgentJobHandler>();

    register(name: string, handler: AgentJobHandler) {
        if (this.handlers.has(name)) {
            throw new Error(`agent job handler "${name}" already registered`);
        }
        this.handlers.set(name, handler);
    }

    get(name: string): AgentJobHandler | undefined {
        return this.handlers.get(name);
    }
}
