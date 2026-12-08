import {
  CallHandler,
  ExecutionContext,
  GatewayTimeoutException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { catchError, throwError, TimeoutError, timeout } from 'rxjs';
import type { Observable } from 'rxjs';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  private readonly timeoutMs: number;

  constructor(config?: ConfigService) {
    this.timeoutMs = config?.get<number>('REQUEST_TIMEOUT_MS') ?? 30_000;
  }

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      timeout({ first: this.timeoutMs }),
      catchError((error: unknown) =>
        error instanceof TimeoutError
          ? throwError(
              () =>
                new GatewayTimeoutException(
                  'The request took too long to complete.',
                ),
            )
          : throwError(() => error),
      ),
    );
  }
}
