import { Global, Module } from '@nestjs/common';
import { TelegramService } from './services/telegram.service';

/** Глобальный: уведомления шлют почти все модули. */
@Global()
@Module({
    providers: [TelegramService],
    exports: [TelegramService],
})
export class TelegramModule {}
