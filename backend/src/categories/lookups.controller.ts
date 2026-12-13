import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { Roles } from '../common/decorators/roles.decorator';
import { toTeamDto, toUserRef } from '../users/user.mapper';

/** Active reference data for forms and filters. */
@Controller('lookups')
export class LookupsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async lookups() {
    const [categories, priorities, teams] = await Promise.all([
      this.prisma.category.findMany({
        where: { active: true, team: { active: true } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.priority.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.team.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      categories: categories.map((c) => ({ id: c.id, name: c.name, teamId: c.teamId, active: c.active })),
      priorities: priorities.map((p) => ({ code: p.code, name: p.name })),
      teams: teams.map(toTeamDto),
    };
  }

  /** Active analysts and team leads of a team — candidates for assignment (FR-014). */
  @Get('assignees')
  @Roles('ANALYST', 'TEAM_LEAD', 'ADMIN')
  async assignees(@Query('teamId', new ParseUUIDPipe()) teamId: string) {
    const users = await this.prisma.user.findMany({
      where: { teamId, status: 'ACTIVE', role: { in: ['ANALYST', 'TEAM_LEAD'] } },
      orderBy: { displayName: 'asc' },
      select: { id: true, displayName: true },
    });
    return users.map(toUserRef);
  }
}
