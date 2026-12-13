import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Team, User, UserTokenPurpose } from '@prisma/client';
import { AppConfig } from '../common/config/app-config';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../email/notifications/notifications.service';
import { LockedError, UnauthorizedError, ValidationError } from '../common/errors/domain-errors';
import { TokenService } from './token.service';
import { PasswordService } from './password.service';
import { applyFailedLogin, isLocked, refreshTokenState } from './auth-policy';
import { toUserDto } from '../users/user.mapper';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface SessionResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  user: ReturnType<typeof toUserDto>;
}

type UserWithTeam = User & { team?: Team | null };

const VERIFY_HOURS = 24;
const RESET_HOURS = 1;
// Equalizes response timing when the email is unknown.
const DUMMY_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO5x8VQ8zFv0K3wJqC7nqK5WbqzG8dZ0a';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
  ) {}

  // ------------------------------------------------------------ registration (FR-003)

  async register(dto: { email: string; displayName: string; password: string }): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      // Identical response; an unverified account simply gets a fresh link.
      if (existing.status === 'PENDING_VERIFICATION') await this.issueVerification(existing);
      return;
    }
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        displayName: dto.displayName,
        passwordHash: await this.passwords.hash(dto.password),
        role: 'REQUESTER',
        status: 'PENDING_VERIFICATION',
      },
    });
    await this.audit.record({
      action: 'auth.registered',
      entityType: 'user',
      entityId: user.id,
      after: { email: user.email, role: user.role, status: user.status },
      actor: { id: user.id, role: user.role },
    });
    await this.issueVerification(user);
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user?.status === 'PENDING_VERIFICATION') await this.issueVerification(user);
  }

  private async issueVerification(user: User): Promise<void> {
    const raw = await this.createUserToken(user.id, 'EMAIL_VERIFY', VERIFY_HOURS);
    await this.notifications.notify({
      recipientId: user.id,
      event: 'auth.verify_email',
      subject: 'Confirm your RequestHub account',
      template: 'verify-email',
      data: { link: `${this.config.get('APP_BASE_URL')}/verify-email?token=${encodeURIComponent(raw)}` },
    });
  }

  async verifyEmail(raw: string): Promise<void> {
    const token = await this.consumeUserToken(raw, 'EMAIL_VERIFY');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: token.userId } });
    if (user.status === 'PENDING_VERIFICATION') {
      await this.prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } });
      await this.audit.record({
        action: 'auth.email_verified',
        entityType: 'user',
        entityId: user.id,
        before: { status: user.status },
        after: { status: 'ACTIVE' },
        actor: { id: user.id, role: user.role },
      });
    }
  }

  // ------------------------------------------------------------ sign-in (FR-001, FR-005)

  async login(email: string, password: string, meta: ClientMeta): Promise<SessionResult> {
    const now = new Date();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      await this.passwords.verify(password, DUMMY_HASH);
      throw new UnauthorizedError('Invalid email or password.');
    }
    if (isLocked(user.lockedUntil, now)) {
      throw new LockedError('Too many failed sign-in attempts. Try again in a few minutes.');
    }
    const actor = { id: user.id, role: user.role };
    if (!(await this.passwords.verify(password, user.passwordHash))) {
      const outcome = applyFailedLogin(user.failedLoginCount, now);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: outcome.failedLoginCount, lockedUntil: outcome.lockedUntil },
      });
      await this.audit.record({ action: 'auth.login_failed', entityType: 'user', entityId: user.id, actor });
      if (outcome.locked) {
        await this.audit.record({
          action: 'auth.locked',
          entityType: 'user',
          entityId: user.id,
          after: { lockedUntil: outcome.lockedUntil },
          actor,
        });
        throw new LockedError('Too many failed sign-in attempts. Try again in 15 minutes.');
      }
      throw new UnauthorizedError('Invalid email or password.');
    }
    if (user.status === 'PENDING_VERIFICATION') {
      throw new UnauthorizedError('Please confirm your email address before signing in.');
    }
    if (user.status !== 'ACTIVE') throw new UnauthorizedError('This account is deactivated.');

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
      include: { team: true },
    });
    await this.audit.record({ action: 'auth.login_succeeded', entityType: 'user', entityId: user.id, actor });
    return this.startSession(updated, meta);
  }

  /** Issues a new refresh-token family plus an access token. */
  async startSession(user: UserWithTeam, meta: ClientMeta): Promise<SessionResult> {
    const raw = TokenService.randomToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: TokenService.hash(raw),
        expiresAt: new Date(Date.now() + this.config.get('REFRESH_TTL_DAYS') * 86_400_000),
        userAgent: meta.userAgent?.slice(0, 255),
        ip: meta.ip,
      },
    });
    return this.session(user, raw);
  }

  private session(user: UserWithTeam, refreshToken: string): SessionResult {
    return {
      accessToken: this.tokens.signAccess({ sub: user.id, role: user.role, tv: user.tokenVersion }),
      expiresIn: this.tokens.accessTtlSeconds,
      refreshToken,
      user: toUserDto(user),
    };
  }

  // ------------------------------------------------------------ refresh rotation (FR-004)

  async refresh(raw: string | undefined, meta: ClientMeta): Promise<SessionResult> {
    if (!raw) throw new UnauthorizedError('No session.');
    const now = new Date();
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: TokenService.hash(raw) },
    });
    if (!stored) throw new UnauthorizedError('Session expired.');
    const state = refreshTokenState(stored, now, this.config.get('REFRESH_IDLE_HOURS'));
    if (state !== 'valid') {
      await this.revokeFamily(stored.familyId);
      if (state === 'reused') {
        await this.audit.record({
          action: 'auth.refresh_reuse_detected',
          entityType: 'user',
          entityId: stored.userId,
          actor: null,
        });
      }
      throw new UnauthorizedError('Session expired.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: stored.userId }, include: { team: true } });
    if (!user || user.status !== 'ACTIVE') {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Session expired.');
    }
    const nextRaw = TokenService.randomToken();
    await this.prisma.$transaction(async (tx) => {
      const next = await tx.refreshToken.create({
        data: {
          userId: user.id,
          familyId: stored.familyId,
          tokenHash: TokenService.hash(nextRaw),
          expiresAt: stored.expiresAt, // absolute lifetime is per family
          userAgent: meta.userAgent?.slice(0, 255),
          ip: meta.ip,
        },
      });
      const res = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: now, replacedById: next.id },
      });
      if (res.count === 0) throw new UnauthorizedError('Session expired.');
    });
    return this.session(user, nextRaw);
  }

  async logout(raw: string | undefined): Promise<void> {
    if (!raw) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: TokenService.hash(raw) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  private revokeFamily(familyId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ------------------------------------------------------------ password reset (FR-006)

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') return;
    const raw = await this.createUserToken(user.id, 'PASSWORD_RESET', RESET_HOURS);
    await this.notifications.notify({
      recipientId: user.id,
      event: 'auth.password_reset',
      subject: 'Reset your RequestHub password',
      template: 'password-reset',
      data: { link: `${this.config.get('APP_BASE_URL')}/reset-password?token=${encodeURIComponent(raw)}` },
    });
  }

  async resetPassword(raw: string, newPassword: string): Promise<void> {
    const token = await this.consumeUserToken(raw, 'PASSWORD_RESET');
    const user = await this.prisma.user.update({
      where: { id: token.userId },
      data: {
        passwordHash: await this.passwords.hash(newPassword),
        tokenVersion: { increment: 1 },
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await this.revokeAllSessions(user.id);
    await this.audit.record({
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: user.id,
      actor: { id: user.id, role: user.role },
    });
  }

  // ------------------------------------------------------------ single-use tokens

  private async createUserToken(userId: string, purpose: UserTokenPurpose, hours: number): Promise<string> {
    // Invalidate earlier unused tokens of the same purpose (resend semantics, FR-003).
    await this.prisma.userToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: new Date() },
    });
    const raw = TokenService.randomToken();
    await this.prisma.userToken.create({
      data: {
        userId,
        purpose,
        tokenHash: TokenService.hash(raw),
        expiresAt: new Date(Date.now() + hours * 3_600_000),
      },
    });
    return raw;
  }

  private async consumeUserToken(raw: string, purpose: UserTokenPurpose) {
    const now = new Date();
    const token = await this.prisma.userToken.findUnique({ where: { tokenHash: TokenService.hash(raw) } });
    if (!token || token.purpose !== purpose || token.usedAt || token.expiresAt <= now) {
      throw new ValidationError('This link is invalid or has expired.', [
        { field: 'token', message: 'invalid or expired' },
      ]);
    }
    const res = await this.prisma.userToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: now },
    });
    if (res.count === 0) throw new ValidationError('This link has already been used.');
    return token;
  }
}
