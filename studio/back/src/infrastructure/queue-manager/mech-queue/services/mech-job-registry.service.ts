import { Injectable } from '@nestjs/common';
import { MechJobHandler } from '../types/mech-job-handler.type';

/**
 * Обработчики джоб регистрируются модулями сами (в onModuleInit), поэтому очередь
 * не импортирует ни clip-manager, ни publishing-manager — циклов нет.
 */
@Injectable()
export class MechJobRegistryService {
    private readonly handlers = new Map<string, MechJobHandler>();

    register(name: string, handler: MechJobHandler) {
        if (this.handlers.has(name)) {
            throw new Error(`mech job handler "${name}" already registered`);
        }
        this.handlers.set(name, handler);
    }

    get(name: string): MechJobHandler | undefined {
        return this.handlers.get(name);
    }
}
