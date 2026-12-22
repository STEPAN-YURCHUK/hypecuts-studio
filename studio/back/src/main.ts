import { HttpException, HttpStatus, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './shared/filters/global-exception.filter';

async function start() {
    const PORT = process.env.PORT || 4100;
    const app = await NestFactory.create<NestExpressApplication>(AppModule);

    app.setGlobalPrefix('api/v1');
    // Дашборд только локальный — Next.js на другом порту
    app.enableCors({ origin: true });
    // Без этого onApplicationShutdown не вызывается: Bull не отпустит джобы, claude-процессы останутся сиротами
    app.enableShutdownHooks();

    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalPipes(
        new ValidationPipe({
            transform: true,
            whitelist: true,
            exceptionFactory: (errors) => {
                throw new HttpException(
                    { message: 'not_valid_data', errors },
                    HttpStatus.BAD_REQUEST,
                );
            },
        }),
    );

    // Только localhost: наружу студия не смотрит
    await app.listen(PORT, '127.0.0.1', () =>
        console.log('\x1b[1m\x1b[30m\x1b[48;2;200;255;0m%s\x1b[0m', ` HypeCuts Studio API on ${PORT} `),
    );
}

start();
