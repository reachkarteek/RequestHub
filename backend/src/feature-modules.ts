import type { Type } from '@nestjs/common';
import { EventsModule } from './common/events/events.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { TicketsModule } from './tickets/tickets.module';
import { SlaModule } from './sla/sla.module';
import { EmailIntakeModule } from './email/email-intake.module';
import { ReportsModule } from './reports/reports.module';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';

/** Feature modules registered per user story. */
export const FEATURE_MODULES: Type<unknown>[] = [EventsModule, AuthModule, UsersModule, TicketsModule, SlaModule, EmailIntakeModule, ReportsModule, AdminModule, AiModule];
