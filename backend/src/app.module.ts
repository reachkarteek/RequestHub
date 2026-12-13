import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppConfigModule } from './common/config/config.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { LoggingModule } from './common/logging/logging.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { AuditModule } from './audit/audit.module';
import { AuthCoreModule } from './auth/auth-core.module';
import { JobsModule } from './jobs/jobs.module';
import { EmailModule } from './email/email.module';
import { SettingsModule } from './settings/settings.module';
import { HealthController } from './health/health.controller';
import { FEATURE_MODULES } from './feature-modules';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    // Brute-force protection for /auth/* (applied by ThrottlerGuard on AuthController).
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: Number(process.env.AUTH_RATE_LIMIT_PER_MINUTE ?? 20) },
    ]),
    PrismaModule,
    AuditModule,
    AuthCoreModule,
    JobsModule,
    SettingsModule,
    EmailModule,
    ...FEATURE_MODULES,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
