import { resolve, sep } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '@app/app.module.js';
import { configureApp } from '@app/app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);
  configureApp(app);
  const webRoot = resolve(process.cwd(), 'web/dist');
  app.useStaticAssets(webRoot, {
    setHeaders: (response, file) => {
      const fingerprinted = file.startsWith(resolve(webRoot, 'assets') + sep);
      response.setHeader(
        'Cache-Control',
        fingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      if (file.endsWith('.html')) {
        // The built workspaces use local scripts, styles, fonts and API calls.
        response.setHeader(
          'Content-Security-Policy',
          [
            "default-src 'none'",
            "script-src 'self'",
            "style-src 'self'",
            "font-src 'self'",
            "img-src 'self'",
            "connect-src 'self'",
            "base-uri 'none'",
            "form-action 'self'",
            "frame-ancestors 'none'",
          ].join('; '),
        );
      }
    },
  });

  // The interactive API docs are a development aid, not a production surface.
  if (config.get('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Service Request Tracker API')
      .setDescription('Multi-tenant service request management API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }

  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('PORT'), '0.0.0.0');
}
await bootstrap();
