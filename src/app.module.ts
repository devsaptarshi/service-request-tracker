import { Module } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ConfigModule } from '@nestjs/config';
import { ScopesGuard } from '@app/permissions/scopes.guard.js';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '@app/auth/auth.module.js';
import { AuditInterceptor } from '@app/audit/audit.interceptor.js';
import { AuditModule } from '@app/audit/audit.module.js';
import { BranchesModule } from '@app/branches/branches.module.js';
import { validateEnvironment } from '@app/config/environment.js';
import { HealthModule } from '@app/health/health.module.js';
import { JobsModule } from '@app/jobs/jobs.module.js';
import { OrganizationsModule } from '@app/organizations/organizations.module.js';
import { PermissionsModule } from '@app/permissions/permissions.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { RedisModule } from '@app/redis/redis.module.js';
import { RedisThrottlerStorage } from '@app/redis/redis-throttler.storage.js';
import { RequestsModule } from '@app/requests/requests.module.js';
import { UsersModule } from '@app/users/users.module.js';
import { TimeoutInterceptor } from '@app/http/timeout.interceptor.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [RedisThrottlerStorage, ConfigService],
      useFactory: (storage: RedisThrottlerStorage, config: ConfigService) => ({
        throttlers: [
          { ttl: 60_000, limit: config.getOrThrow<number>('THROTTLE_LIMIT') },
        ],
        storage,
      }),
    }),
    EventEmitterModule.forRoot({ global: true }),
    PrismaModule,
    RedisModule,
    AuthModule,
    AuditModule,
    JobsModule,
    OrganizationsModule,
    BranchesModule,
    UsersModule,
    PermissionsModule,
    RequestsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: AuthenticationGuard },
    { provide: APP_GUARD, useClass: ScopesGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
  ],
})
export class AppModule {}
