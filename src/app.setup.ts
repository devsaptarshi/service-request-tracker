import {
  type INestApplication,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter } from '@app/http/api-exception.filter.js';

/** Everything that makes the app behave like production; shared by main.ts and e2e tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  const proxyHops = config.get<number>('TRUST_PROXY') ?? 0;
  if (proxyHops > 0) {
    // Without this every client shares the load balancer's IP (rate limits and audit IPs break).
    (app as NestExpressApplication).set('trust proxy', proxyHops);
  }

  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use('/api', (_req: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.enableCors({
    origin: config.getOrThrow<string>('CORS_ORIGIN'),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          message: 'Request validation failed.',
          details: errors.map((error) => ({
            field: error.property,
            constraints: Object.values(error.constraints ?? {}),
          })),
        }),
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}
