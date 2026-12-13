import { Controller, Get, Module } from '@nestjs/common';
import { SlaModule } from '../sla/sla.module';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthUser } from '../common/auth-user';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** GET /me/summary — personal workload for analysts and team leads (FR-025). */
@Controller('me')
export class PersonalSummaryController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  @Roles('ANALYST', 'TEAM_LEAD')
  summary(@CurrentUser() user: AuthUser) {
    return this.reports.personalSummary(user);
  }
}

@Module({
  imports: [SlaModule],
  controllers: [ReportsController, PersonalSummaryController],
  providers: [ReportsService],
})
export class ReportsModule {}
