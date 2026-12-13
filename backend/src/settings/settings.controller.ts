import { Body, Controller, Get, Patch } from '@nestjs/common';
import { IsBoolean, IsEmail, IsInt, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppConfig } from '../common/config/app-config';
import { ValidationError } from '../common/errors/domain-errors';
import { SettingsService, SETTING_KEYS } from './settings.service';

export class SettingsDto {
  @IsOptional() @IsBoolean() aiEnabled?: boolean;
  @IsOptional() @IsEmail() supportAddress?: string;
  @IsOptional() @IsUUID() defaultTeamId?: string;
  @IsOptional() @IsInt() @Min(1) @Max(60) autoCloseBusinessDays?: number;
  @IsOptional() @IsNumber() @Min(0.05) @Max(0.9) slaAtRiskThreshold?: number;
}

const MAP: Record<keyof SettingsDto, string> = {
  aiEnabled: SETTING_KEYS.aiEnabled,
  supportAddress: SETTING_KEYS.supportAddress,
  defaultTeamId: SETTING_KEYS.defaultTeamId,
  autoCloseBusinessDays: SETTING_KEYS.autoCloseBusinessDays,
  slaAtRiskThreshold: SETTING_KEYS.slaAtRiskThreshold,
};

/** System settings (FR-031). */
@Controller('admin/settings')
@Roles('ADMIN')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
  ) {}

  @Get()
  async get() {
    return {
      aiEnabled: await this.settings.get<boolean>(SETTING_KEYS.aiEnabled, true),
      supportAddress: await this.settings.get<string>(SETTING_KEYS.supportAddress, this.config.get('SUPPORT_ADDRESS')),
      defaultTeamId: await this.settings.get<string>(SETTING_KEYS.defaultTeamId),
      autoCloseBusinessDays: await this.settings.get<number>(SETTING_KEYS.autoCloseBusinessDays, 5),
      slaAtRiskThreshold: await this.settings.get<number>(SETTING_KEYS.slaAtRiskThreshold, 0.2),
    };
  }

  @Patch()
  async update(@Body() dto: SettingsDto) {
    if (dto.defaultTeamId) {
      const team = await this.prisma.team.findUnique({ where: { id: dto.defaultTeamId } });
      if (!team?.active) {
        throw new ValidationError('Default team must be an active team.', [{ field: 'defaultTeamId', message: 'inactive or unknown' }]);
      }
    }
    const before = await this.get();
    for (const [k, v] of Object.entries(dto) as [keyof SettingsDto, unknown][]) {
      if (v !== undefined) await this.settings.set(MAP[k], v);
    }
    const after = await this.get();
    await this.audit.record({ action: 'settings.updated', entityType: 'settings', entityId: 'system', before, after });
    return after;
  }
}
