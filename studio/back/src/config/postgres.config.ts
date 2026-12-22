import { ConfigService } from '@nestjs/config';
import { SequelizeModuleOptions } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize';

// prettier-ignore
export const getPostgresConfig = (configService: ConfigService): SequelizeModuleOptions => {
    return {
        dialect: 'postgres',
        logging: false,
        autoLoadModels: true,
        // Схему ведут только миграции (npm run migrate), synchronize не трогает таблицы
        synchronize: false,
        define: {
            underscored: true,
        },
        host: configService.get<string>('POSTGRES_HOST'),
        port: configService.get<number>('POSTGRES_PORT'),
        username: configService.get<string>('POSTGRES_USER'),
        password: configService.get<string>('POSTGRES_PASSWORD'),
        database: configService.get<string>('POSTGRES_DATABASE'),
        timezone: '+00:00',
        dialectOptions: {
            timezone: '+00:00',
        },
        models: [],
        hooks: {
            afterConnect(connection: Sequelize) {
                return connection.query("SET timezone = 'UTC';").then(() => undefined);
            },
        },
    };
};
