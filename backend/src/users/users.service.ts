import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { NotFoundError, ValidationError } from '../common/errors/domain-errors';
import { OPTIONAL_EVENTS } from '../email/notifications/notification-events';
import type { AuthUser } from '../common/auth-user';
import { toUserDto } from './user.mapper';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async me(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { team: true } });
    if (!user) throw new NotFoundError('User not found.');
    return toUserDto(user);
  }

  async updateMe(
    actor: AuthUser,
    dto: { displayName?: string; notificationPrefs?: Record<string, boolean> },
  ) {
    const before = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    let prefs: Record<string, boolean> | undefined;
    if (dto.notificationPrefs) {
      // Only non-essential events can be switched off (FR-023).
      const invalid = Object.entries(dto.notificationPrefs).filter(
        ([k, v]) => !OPTIONAL_EVENTS.includes(k as never) || typeof v !== 'boolean',
      );
      if (invalid.length) {
        throw new ValidationError('Unknown or non-optional notification preference.', [
          { field: 'notificationPrefs', message: `not allowed: ${invalid.map(([k]) => k).join(', ')}` },
        ]);
      }
      prefs = {
        ...((before.notificationPrefs ?? {}) as Record<string, boolean>),
        ...dto.notificationPrefs,
      };
    }
    const user = await this.prisma.user.update({
      where: { id: actor.id },
      data: {
        displayName: dto.displayName ?? undefined,
        notificationPrefs: prefs ? (prefs as Prisma.InputJsonValue) : undefined,
      },
      include: { team: true },
    });
    await this.audit.record({
      action: 'user.profile_updated',
      entityType: 'user',
      entityId: user.id,
      before: { displayName: before.displayName, notificationPrefs: before.notificationPrefs },
      after: { displayName: user.displayName, notificationPrefs: user.notificationPrefs },
    });
    return toUserDto(user);
  }

  /** Verifies the current password and rotates token_version (revoking other sessions). */
  async changePassword(actor: AuthUser, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await this.passwords.verify(current, user.passwordHash))) {
      throw new ValidationError('Current password is incorrect.', [
        { field: 'currentPassword', message: 'incorrect' },
      ]);
    }
    if (current === next) {
      throw new ValidationError('New password must differ from the current one.', [
        { field: 'newPassword', message: 'must differ from current password' },
      ]);
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.passwords.hash(next),
        tokenVersion: { increment: 1 },
        mustChangePassword: false,
      },
      include: { team: true },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({ action: 'user.password_changed', entityType: 'user', entityId: user.id });
    return updated;
  }
}
