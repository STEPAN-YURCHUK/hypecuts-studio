import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';

/**
 * Ответ ошибки всегда `{ status, message, errors? }`. message — ключ (`clip_not_found`),
 * дашборд сам решает, как его показать. i18n нет: интерфейс один и для одного человека.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(GlobalExceptionFilter.name);

    catch(exception: unknown, host: ArgumentsHost) {
        const response = host.switchToHttp().getResponse<Response>();

        if (exception instanceof HttpException) {
            const status = exception.getStatus();
            const body = exception.getResponse();
            const payload =
                typeof body === 'string'
                    ? { status, message: body }
                    : { status, ...(body as Record<string, unknown>) };
            response.status(status).json(payload);
            return;
        }

        this.logger.error(exception instanceof Error ? exception.stack : String(exception));
        response
            .status(HttpStatus.INTERNAL_SERVER_ERROR)
            .json({ status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'internal_server_error' });
    }
}
