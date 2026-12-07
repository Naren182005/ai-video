import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ApiError } from '@cinekart/contracts';
import type { Response } from 'express';

const DEFAULT_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMITED',
};

/** Every error leaves the API in one shape: { statusCode, code, message, details? }. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let body: ApiError;

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();
      const r = (typeof response === 'object' ? response : { message: response }) as Record<string, unknown>;
      const message = Array.isArray(r.message) ? String(r.message[0]) : String(r.message ?? exception.message);
      body = {
        statusCode,
        code: typeof r.code === 'string' ? r.code : (DEFAULT_CODES[statusCode] ?? 'ERROR'),
        message,
        ...(r.details !== undefined ? { details: r.details } : {}),
      };
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      body = { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, code: 'INTERNAL', message: 'Something went wrong' };
    }
    res.status(body.statusCode).json(body);
  }
}
