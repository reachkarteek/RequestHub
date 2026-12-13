import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { Prisma } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService, SETTING_KEYS } from '../settings/settings.service';
import { ConflictError, NotFoundError, UnprocessableError, ValidationError } from '../common/errors/domain-errors';
import { toTeamDto } from '../users/user.mapper';
import { toCategoryDto } from '../tickets/tickets.mapper';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TeamInput {
  @Transform(trim) @IsString() @Length(1, 80) name: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class CategoryInput {
  @Transform(trim) @IsString() @Length(1, 80) name: string;
  @IsUUID() teamId: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Teams (FR-031): name "unique, 1–80"; the default team cannot be deactivated. */
@Controller('admin/teams')
@Roles('ADMIN')
export class AdminTeamsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async list() {
    return (await this.prisma.team.findMany({ orderBy: { name: 'asc' } })).map(toTeamDto);
  }

  @Post()
  @HttpCode(201)
  async create(@Body() dto: TeamInput) {
    try {
      const team = await this.prisma.team.create({ data: { name: dto.name, description: dto.description, active: dto.active ?? true } });
      await this.audit.record({ action: 'team.created', entityType: 'team', entityId: team.id, after: toTeamDto(team) });
      return toTeamDto(team);
    } catch (e) {
      if (isUnique(e)) throw new ConflictError('A team with this name already exists.');
      throw e;
    }
  }

  @Patch(':teamId')
  async update(@Param('teamId', new ParseUUIDPipe()) id: string, @Body() dto: TeamInput) {
    const before = await this.prisma.team.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('Team not found.');
    if (dto.active === false && (await this.settings.get<string>(SETTING_KEYS.defaultTeamId)) === id) {
      throw new UnprocessableError('The default team for uncategorized tickets cannot be deactivated.');
    }
    try {
      const team = await this.prisma.team.update({ where: { id }, data: { name: dto.name, description: dto.description, active: dto.active } });
      await this.audit.record({ action: 'team.updated', entityType: 'team', entityId: id, before: toTeamDto(before), after: toTeamDto(team) });
      return toTeamDto(team);
    } catch (e) {
      if (isUnique(e)) throw new ConflictError('A team with this name already exists.');
      throw e;
    }
  }
}

/** Categories (FR-031): name "unique per team, 1–80"; inactive ones disappear from lookups. */
@Controller('admin/categories')
@Roles('ADMIN')
export class AdminCategoriesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    return (await this.prisma.category.findMany({ orderBy: [{ name: 'asc' }] })).map(toCategoryDto);
  }

  private async checkTeam(teamId: string) {
    if (!(await this.prisma.team.findUnique({ where: { id: teamId } }))) {
      throw new ValidationError('Team not found.', [{ field: 'teamId', message: 'unknown' }]);
    }
  }

  @Post()
  @HttpCode(201)
  async create(@Body() dto: CategoryInput) {
    await this.checkTeam(dto.teamId);
    try {
      const c = await this.prisma.category.create({ data: { name: dto.name, teamId: dto.teamId, active: dto.active ?? true } });
      await this.audit.record({ action: 'category.created', entityType: 'category', entityId: c.id, after: toCategoryDto(c) });
      return toCategoryDto(c);
    } catch (e) {
      if (isUnique(e)) throw new ConflictError('This team already has a category with that name.');
      throw e;
    }
  }

  @Patch(':categoryId')
  async update(@Param('categoryId', new ParseUUIDPipe()) id: string, @Body() dto: CategoryInput) {
    const before = await this.prisma.category.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('Category not found.');
    await this.checkTeam(dto.teamId);
    try {
      const c = await this.prisma.category.update({ where: { id }, data: { name: dto.name, teamId: dto.teamId, active: dto.active } });
      await this.audit.record({ action: 'category.updated', entityType: 'category', entityId: id, before: toCategoryDto(before), after: toCategoryDto(c) });
      return toCategoryDto(c);
    } catch (e) {
      if (isUnique(e)) throw new ConflictError('This team already has a category with that name.');
      throw e;
    }
  }
}
