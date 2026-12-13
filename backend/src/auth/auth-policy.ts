/** Pure authentication policies (unit-tested; FR-004, FR-005). */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export interface FailedLoginOutcome {
  failedLoginCount: number;
  lockedUntil: Date | null;
  locked: boolean;
}

/** Applies one failed attempt: the 5th consecutive failure locks the account for 15 minutes. */
export function applyFailedLogin(previousCount: number, now: Date): FailedLoginOutcome {
  const count = previousCount + 1;
  if (count >= MAX_FAILED_LOGINS) {
    return {
      failedLoginCount: 0,
      lockedUntil: new Date(now.getTime() + LOCKOUT_MINUTES * 60_000),
      locked: true,
    };
  }
  return { failedLoginCount: count, lockedUntil: null, locked: false };
}

export const isLocked = (lockedUntil: Date | null | undefined, now: Date) =>
  !!lockedUntil && lockedUntil.getTime() > now.getTime();

export type RefreshState = 'valid' | 'reused' | 'expired' | 'idle';

/** Classifies a stored refresh token: rotation reuse, absolute expiry, or idle timeout. */
export function refreshTokenState(
  token: { revokedAt: Date | null; expiresAt: Date; lastUsedAt: Date },
  now: Date,
  idleHours: number,
): RefreshState {
  if (token.revokedAt) return 'reused';
  if (token.expiresAt.getTime() <= now.getTime()) return 'expired';
  if (token.lastUsedAt.getTime() + idleHours * 3_600_000 <= now.getTime()) return 'idle';
  return 'valid';
}
