import { Injectable } from '@nestjs/common';
import { AuditSource, Prisma, Role } from '@prisma/client';
import { PrismaService, type Db } from '../common/prisma/prisma.service';
import { RequestContext } from '../common/request-context/request-context';
import type { AuthUser } from '../common/auth-user';

export interface AuditInput {
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  source?: AuditSource;
  /** Defaults to the request's authenticated user; `null` = system. */
  actor?: Pick<AuthUser, 'id' | 'role'> | null;
}

const norm = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v);

/** Returns only keys whose values differ between before and after. */
export function diff(
  before?: Record<string, unknown> | null,
  after?: Record<string, unknown> | null,
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } {
  if (!before || !after) {
    const clean = (o?: Record<string, unknown> | null) =>
      o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, norm(v)])) : null;
    return { before: clean(before), after: clean(after) };
  }
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const bv = norm(before[key]);
    const av = norm(after[key]);
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      b[key] = bv ?? null;
      a[key] = av ?? null;
    }
  }
  return { before: b, after: a };
}

/** Append-only audit writer (Constitution Principle I). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditInput, db: Db = this.prisma): Promise<void> {
    const ctx = RequestContext.get();
    const actor = input.actor === undefined ? ctx?.user : input.actor;
    const d = diff(input.before, input.after);
    await db.auditEntry.create({
      data: {
        actorId: actor?.id ?? null,
        actorRole: (actor?.role as Role | undefined) ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        before: (d.before ?? Prisma.DbNull) as Prisma.InputJsonValue,
        after: (d.after ?? Prisma.DbNull) as Prisma.InputJsonValue,
        source: input.source ?? (actor ? AuditSource.PORTAL : AuditSource.SYSTEM),
        requestId: ctx?.requestId ?? null,
        ip: ctx?.ip ?? null,
      },
    });
  }

  accessDenied(user: Pick<AuthUser, 'id' | 'role'> | undefined, entityType: string, entityId: string) {
    return this.record({ action: 'access.denied', entityType, entityId, actor: user ?? null });
  }
}
