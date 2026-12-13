import { Controller, Get, Header, Param, ParseEnumPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthUser } from '../common/auth-user';
import { ReportsService, REPORTS, type ReportName } from './reports.service';
import { toCsv } from './csv';

export class ReportQuery {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsIn(['P1', 'P2', 'P3', 'P4']) priority?: string;
  @IsOptional() @IsIn(['day', 'week', 'month']) granularity?: 'day' | 'week' | 'month';
}

const reportPipe = new ParseEnumPipe(Object.fromEntries(REPORTS.map((r) => [r, r])));

/** Dashboards (FR-024) for team leads (own team) and administrators; CSV export (FR-026). */
@Controller('reports')
@Roles('TEAM_LEAD', 'ADMIN')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':report')
  run(@CurrentUser() user: AuthUser, @Param('report', reportPipe) report: ReportName, @Query() q: ReportQuery) {
    return this.reports.run(user, report, q);
  }

  @Get(':report/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(
    @CurrentUser() user: AuthUser,
    @Param('report', reportPipe) report: ReportName,
    @Query() q: ReportQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Content-Disposition', `attachment; filename="${report}-${new Date().toISOString().slice(0, 10)}.csv"`);
    if (report === 'open-tickets') return toCsv(await this.reports.openTicketRows(user, q));
    const result = await this.reports.run(user, report, q);
    return toCsv(result.rows);
  }
}
