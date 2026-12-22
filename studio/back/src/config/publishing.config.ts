import { ConfigService } from '@nestjs/config';
import { PublishingConfig } from 'src/modules/publishing-manager/post/types/publishing-config.type';

export const getPublishingConfig = (configService: ConfigService): PublishingConfig => {
    return {
        mode: configService.get<string>('PUBLISH_MODE') === 'schedule' ? 'schedule' : 'draft',
        notBefore: new Date(configService.get<string>('PUBLISH_NOT_BEFORE') || 0),
    };
};
