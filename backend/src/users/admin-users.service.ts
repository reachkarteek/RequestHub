import { Injectable } from '@nestjs/common';
import { Prisma, Role, type User } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { NotificationsService } from '../email/notifications/notifications.service';
import {
  ConflictError, NotFoundError, UnprocessableError, ValidationError,
} from '../common/errors/domain-errors';
import { skipTake, toPage } from '../common/pagination/pagination';
import type { AuthUser } from '../common/auth-user';
import { toUserDto } from './user.mapper';
import type { CreateUserDto, ListUsersQuery, UpdateUserDto } from './dto/admin-user.dto';

const TEAM_ROLES: Role[] = ['ANALYST', 'TEAM_LEAD'];
const OPEN = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER'] as const;

/** User administration (FR-031): accounts, roles, teams, deactivation, password resets. */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(q: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {
      ...(q.role ? { role: q.role } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { displayName: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, include: { team: true }, orderBy: { displayName: 'asc' }, ...skipTake(q) }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(rows.map(toUserDto), total, q);
  }

  /** Staff roles need an active team; requesters have none (data-model User.team_id). */
  private async checkTeam(role: Role, teamId: string | null | undefined): Promise<string | null> {
    if (role === 'REQUESTER') {
      if (teamId) throw new ValidationError('Requesters cannot belong to a team.', [{ field: 'teamId', message: 'must be empty for REQUESTER' }]);
      return null;
    }
    if (!teamId) {
      if (TEAM_ROLES.includes(role)) {
        throw new ValidationError('Analysts and team leads must belong to a team.', [{ field: 'teamId', message: 'required' }]);
      }
      return null;
    }
    const team = await this.prisma.team.findUnique({ where: { id: teamId } });
    if (!team || !team.active) throw new ValidationError('Team not found or inactive.', [{ field: 'teamId', message: 'inactive or unknown' }]);
    return team.id;
  }

  async create(dto: CreateUserDto) {
    if (await this.prisma.user.findUnique({ where: { email: dto.email } })) {
      throw new ConflictError('A user with this email already exists.');
    }
    const teamId = await this.checkTeam(dto.role, dto.teamId);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        displayName: dto.displayName,
        role: dto.role,
        teamId,
        status: 'ACTIVE',
        mustChangePassword: true,
        passwordHash: await this.passwords.hash(dto.temporaryPassword),
      },
      include: { team: true },
    });
    await this.audit.record({
      action: 'user.created',
      entityType: 'user',
      entityId: user.id,
      after: { email: user.email, displayName: user.displayName, role: user.role, teamId },
    });
    return toUserDto(user);
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundError('User not found.');
    if (actor.id === id && (dto.status === 'DEACTIVATED' || (dto.role && dto.role !== 'ADMIN'))) {
      throw new UnprocessableError('You cannot deactivate or demote your own account.');
    }
    const role = dto.role ?? before.role;
    const teamId = await this.checkTeam(role, dto.teamId === undefined ? (role === 'REQUESTER' ? null : before.teamId) : dto.teamId);
    const deactivating = dto.status === 'DEACTIVATED' && before.status !== 'DEACTIVATED';
    const roleOrTeamChanged = role !== before.role || teamId !== before.teamId;

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        displayName: dto.displayName ?? undefined,
        role,
        teamId,
        status: dto.status ?? undefined,
        // New role/team claims, or deactivation, end existing sessions (FR-004).
        ...(deactivating || roleOrTeamChanged ? { tokenVersion: { increment: 1 } } : {}),
      },
      include: { team: true },
    });
    if (deactivating || roleOrTeamChanged) {
      await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit.record({
      action: deactivating ? 'user.deactivated' : dto.status === 'ACTIVE' && before.status !== 'ACTIVE' ? 'user.reactivated' : 'user.updated',
      entityType: 'user',
      entityId: id,
      before: { displayName: before.displayName, role: before.role, teamId: before.teamId, status: before.status },
      after: { displayName: user.displayName, role: user.role, teamId: user.teamId, status: user.status },
    });
    if (deactivating || (before.teamId && teamId !== before.teamId)) await this.flagOpenTickets(before);
    return toUserDto(user);
  }

  /**
   * The deactivated (or moved) user's open tickets keep status and assignee but are flagged
   * "needs reassignment"; the team's leads get one essential notification (edge case, FR-031).
   */
  private async flagOpenTickets(user: User): Promise<void> {
    const tickets = await this.prisma.ticket.findMany({
      where: { assigneeId: user.id, status: { in: [...OPEN] }, needsReassignment: false },
      select: { id: true, reference: true, title: true, teamId: true },
    });
    if (!tickets.length) return;
    await this.prisma.tx(async (tx) => {
      await tx.ticket.updateMany({ where: { id: { in: tickets.map((t) => t.id) } }, data: { needsReassignment: true } });
      for (const t of tickets) {
        await this.audit.record(
          { action: 'ticket.needs_reassignment', entityType: 'ticket', entityId: t.id, after: { assigneeId: user.id, reason: 'assignee deactivated' } },
          tx,
        );
      }
    });
    const byTeam = new Map<string, typeof tickets>();
    for (const t of tickets) byTeam.set(t.teamId, [...(byTeam.get(t.teamId) ?? []), t]);
    for (const [teamId, list] of byTeam) {
      const leads = await this.prisma.user.findMany({ where: { teamId, role: 'TEAM_LEAD', status: 'ACTIVE' }, select: { id: true } });
      for (const lead of leads) {
        await this.notifications.notify({
          recipientId: lead.id,
          event: 'ticket.needs_reassignment',
          subject: `${list.length} ticket(s) need reassignment`,
          template: 'needs-reassignment',
          data: { analyst: user.displayName, count: list.length, tickets: list.map((t) => ({ reference: t.reference, title: t.title })) },
        });
      }
    }
  }

  async resetPassword(id: string, temporaryPassword: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundError('User not found.');
    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash: await this.passwords.hash(temporaryPassword),
        mustChangePassword: true,
        tokenVersion: { increment: 1 },
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.record({ action: 'user.password_reset_by_admin', entityType: 'user', entityId: id });
  }
}
