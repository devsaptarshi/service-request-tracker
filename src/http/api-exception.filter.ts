import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@app/generated/prisma/client.js';

/** Expected database errors become proper client errors instead of a 500. */
function prismaToHttp(
  exception: unknown,
): { status: HttpStatus; message: string } | undefined {
  if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) return;
  switch (exception.code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        message: 'That record already exists.',
      };
    case 'P2025':
      return { status: HttpStatus.NOT_FOUND, message: 'Record not found.' };
    case 'P2003':
      return {
        status: HttpStatus.CONFLICT,
        message: 'The record is still referenced by other data.',
      };
    default:
      return;
  }
}

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const mapped = prismaToHttp(exception);
    const status =
      mapped?.status ??
      (exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR);
    const incoming = request.header('x-request-id');
    const requestId =
      incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    const raw =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const payload =
      typeof raw === 'string'
        ? { message: raw }
        : (raw as Record<string, unknown> | undefined);
    const publicMessage =
      status >= HttpStatus.INTERNAL_SERVER_ERROR &&
      status !== HttpStatus.SERVICE_UNAVAILABLE &&
      status !== HttpStatus.GATEWAY_TIMEOUT
        ? 'An unexpected error occurred.'
        : (mapped?.message ??
          (typeof payload?.message === 'string'
            ? payload.message
            : HttpStatus[status]));

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Error ${status} for ${request.method} ${request.path} (request ${requestId})`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.setHeader('x-request-id', requestId);
    response.status(status).json({
      statusCode: status,
      code: this.errorCode(status),
      message: publicMessage,
      ...(payload?.details ? { details: payload.details } : {}),
      ...(Array.isArray(payload?.message) ? { details: payload.message } : {}),
      ...(typeof payload?.retryAfterSeconds === 'number'
        ? { retryAfterSeconds: payload.retryAfterSeconds }
        : {}),
      requestId,
      path: request.path,
      timestamp: new Date().toISOString(),
    });
  }

  private errorCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'bad_request';
      case HttpStatus.UNAUTHORIZED:
        return 'unauthorized';
      case HttpStatus.FORBIDDEN:
        return 'forbidden';
      case HttpStatus.NOT_FOUND:
        return 'not_found';
      case HttpStatus.CONFLICT:
        return 'conflict';
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'validation_error';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'rate_limited';
      case HttpStatus.SERVICE_UNAVAILABLE:
        return 'service_unavailable';
      case HttpStatus.GATEWAY_TIMEOUT:
        return 'timeout';
      default:
        return status >= HttpStatus.INTERNAL_SERVER_ERROR
          ? 'internal_error'
          : 'request_failed';
    }
  }
}
