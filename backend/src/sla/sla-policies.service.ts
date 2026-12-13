import { Injectable } from '@nestjs/common';
import { IANAZone } from 'luxon';
import type { Priority, SlaPolicy, SlaTarget } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotFoundError, ValidationError, type FieldError } from '../common/errors/domain-errors';
import { SlaService } from './sla.service';
import type { SlaPolicyDto } from './dto/sla-policy.dto';

type PolicyWithTargets = SlaPolicy & { targets: (SlaTarget & { priority: Priority })[] };

export function toPolicyDto(p: PolicyWithTargets) {
  return {
    id: p.id,
    name: p.name,
    timeZone: p.timeZone,
    businessDays: p.businessDays,
    businessStart: p.businessStart,
    businessEnd: p.businessEnd,
    holidays: p.holidays.map((h) => h.toISOString().slice(0, 10)),
    isActive: p.isActive,
    targets: [...p.targets]
      .sort((a, b) => a.priority.sortOrder - b.priority.sortOrder)
      .map((t) => ({
        priorityCode: t.priority.code,
        responseMinutes: t.responseMinutes,
        resolutionMinutes: t.resolutionMinutes,
        calendarHours: t.calendarHours,
      })),
  };
}

/** SLA policy versions (FR-018). Policies are immutable; activating one affects new tickets only. */
@Injectable()
export class SlaPoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sla: SlaService,
  ) {}

  async list() {
    const rows = await this.prisma.slaPolicy.findMany({
      include: { targets: { include: { priority: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toPolicyDto);
  }

  async create(dto: SlaPolicyDto) {
    const errors: FieldError[] = [];
    if (!IANAZone.isValidZone(dto.timeZone)) errors.push({ field: 'timeZone', message: 'must be an IANA time zone' });
    if (dto.businessStart >= dto.businessEnd) errors.push({ field: 'businessEnd', message: 'must be after businessStart' });
    const codes = dto.targets.map((t) => t.priorityCode);
    if (new Set(codes).size !== 4) errors.push({ field: 'targets', message: 'exactly one target per priority P1–P4' });
    dto.targets.forEach((t, i) => {
      if (t.resolutionMinutes < t.responseMinutes) {
        errors.push({ field: `targets.${i}.resolutionMinutes`, message: 'must be ≥ responseMinutes' });
      }
    });
    if (errors.length) throw new ValidationError('Invalid SLA policy.', errors);

    const priorities = new Map((await this.prisma.priority.findMany()).map((p) => [p.code, p.id]));
    const created = await this.prisma.slaPolicy.create({
      data: {
        name: dto.name,
        timeZone: dto.timeZone,
        businessDays: [...dto.businessDays].sort(),
        businessStart: dto.businessStart,
        businessEnd: dto.businessEnd,
        holidays: (dto.holidays ?? []).map((h) => new Date(`${h.slice(0, 10)}T00:00:00Z`)),
        isActive: false,
        targets: {
          create: dto.targets.map((t) => ({
            priorityId: priorities.get(t.priorityCode)!,
            responseMinutes: t.responseMinutes,
            resolutionMinutes: t.resolutionMinutes,
            calendarHours: t.calendarHours ?? false,
          })),
        },
      },
      include: { targets: { include: { priority: true } } },
    });
    const dtoOut = toPolicyDto(created);
    await this.audit.record({ action: 'sla_policy.created', entityType: 'sla_policy', entityId: created.id, after: dtoOut });
    return dtoOut;
  }

  async activate(id: string): Promise<void> {
    const policy = await this.prisma.slaPolicy.findUnique({ where: { id } });
    if (!policy) throw new NotFoundError('SLA policy not found.');
    const previous = await this.prisma.slaPolicy.findFirst({ where: { isActive: true } });
    await this.prisma.tx(async (tx) => {
      await tx.slaPolicy.updateMany({ where: { isActive: true }, data: { isActive: false } });
      await tx.slaPolicy.update({ where: { id }, data: { isActive: true, effectiveFrom: new Date() } });
      await this.audit.record(
        {
          action: 'sla_policy.activated',
          entityType: 'sla_policy',
          entityId: id,
          before: { activePolicyId: previous?.id ?? null },
          after: { activePolicyId: id },
        },
        tx,
      );
    });
    this.sla.invalidate();
  }
}
