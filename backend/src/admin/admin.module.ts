import { Module } from '@nestjs/common';
import { AdminUsersController } from '../users/admin-users.controller';
import { AdminUsersService } from '../users/admin-users.service';
import { SettingsController } from '../settings/settings.controller';
import { AuditController } from '../audit/audit.controller';
import { AdminCategoriesController, AdminTeamsController } from './admin-reference.controller';

/** Administration & audit (US7). */
@Module({
  controllers: [AdminUsersController, AdminTeamsController, AdminCategoriesController, SettingsController, AuditController],
  providers: [AdminUsersService],
})
export class AdminModule {}
