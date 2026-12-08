import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuditModule } from '@app/audit/audit.module.js';
import { AuthController } from '@app/auth/auth.controller.js';
import { AuthService } from '@app/auth/auth.service.js';
import { AuthUserService } from '@app/auth/auth-user.service.js';
import { JwtAuthProvider } from '@app/auth/jwt-auth.provider.js';
import { RedisRefreshTokenStore } from '@app/auth/redis-refresh-token.store.js';
import { PermissionsModule } from '@app/permissions/permissions.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { RedisModule } from '@app/redis/redis.module.js';

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        accessToken: {
          key: config.getOrThrow<string>('JWT_SECRET'),
          issuer: config.getOrThrow<string>('JWT_ISSUER'),
          audience: 'service-request-tracker',
          ttl: '15m',
        },
        refreshToken: { ttl: '14d', absoluteTtl: '30d' },
        password: { logN: 17 },
      }),
    }),
    PrismaModule,
    RedisModule,
    PermissionsModule,
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthUserService,
    JwtAuthProvider,
    RedisRefreshTokenStore,
  ],
  exports: [AuthService, AuthUserService, AuthenticationModule],
})
export class AuthModule {}
