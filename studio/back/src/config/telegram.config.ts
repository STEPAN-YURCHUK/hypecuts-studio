import { ConfigService } from '@nestjs/config';
import { TelegramConfig } from 'src/infrastructure/telegram/types/telegram-config.type';

export const getTelegramConfig = (configService: ConfigService): TelegramConfig => {
    return {
        token: configService.get<string>('TELEGRAM_BOT_TOKEN') || null,
        chatId: configService.get<string>('TELEGRAM_CHAT_ID') || null,
    };
};
