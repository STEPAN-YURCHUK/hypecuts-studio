import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Setting } from './models/setting.model';
import { SettingRepository } from './repositories/setting.repository';
import { SettingService } from './services/setting.service';

/** Глобальный: настройки читают кроны в разных модулях. */
@Global()
@Module({
    imports: [SequelizeModule.forFeature([Setting])],
    providers: [SettingRepository, SettingService],
    exports: [SettingService],
})
export class SettingModule {}
