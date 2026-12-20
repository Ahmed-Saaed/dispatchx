import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorEnvelope } from '@dispatchx/contracts';
import type { Response } from 'express';
import type { RequestWithId } from './request-id.middleware';

/**
 * Why: Normalizes every API failure into the shared ApiErrorEnvelope contract so web and
 * mobile clients handle errors consistently and never receive raw internal stack traces.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();
    const requestId = request.requestId ?? 'unknown';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : typeof body === 'object' && body !== null && 'message' in body
            ? String((body as { message: unknown }).message)
            : exception.message;

      const envelope: ApiErrorEnvelope = {
        code: `HTTP_${status}`,
        message,
        requestId,
        details: typeof body === 'object' ? body : undefined,
      };
      response.status(status).json(envelope);
      return;
    }

    const envelope: ApiErrorEnvelope = {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
      requestId,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(envelope);
  }
}
