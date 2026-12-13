import {
  applyFailedLogin,
  isLocked,
  LOCKOUT_MINUTES,
  refreshTokenState,
} from '../../../src/auth/auth-policy';
import { meetsPasswordPolicy } from '../../../src/auth/password.service';

const now = new Date('2026-12-12T10:00:00Z');

describe('lockout policy (FR-005)', () => {
  it('counts failures below the threshold without locking', () => {
    expect(applyFailedLogin(0, now)).toEqual({ failedLoginCount: 1, lockedUntil: null, locked: false });
    expect(applyFailedLogin(3, now)).toEqual({ failedLoginCount: 4, lockedUntil: null, locked: false });
  });

  it('locks for 15 minutes on the 5th consecutive failure and resets the counter', () => {
    const out = applyFailedLogin(4, now);
    expect(out.locked).toBe(true);
    expect(out.failedLoginCount).toBe(0);
    expect(out.lockedUntil!.getTime() - now.getTime()).toBe(LOCKOUT_MINUTES * 60_000);
  });

  it('isLocked is true only while locked_until is in the future', () => {
    expect(isLocked(null, now)).toBe(false);
    expect(isLocked(new Date(now.getTime() + 1000), now)).toBe(true);
    expect(isLocked(new Date(now.getTime() - 1000), now)).toBe(false);
  });
});

describe('refresh token state (FR-004)', () => {
  const base = {
    revokedAt: null as Date | null,
    expiresAt: new Date(now.getTime() + 7 * 86_400_000),
    lastUsedAt: new Date(now.getTime() - 3_600_000),
  };

  it('is valid within absolute and idle limits', () => {
    expect(refreshTokenState(base, now, 24)).toBe('valid');
  });

  it('detects reuse of a rotated (revoked) token', () => {
    expect(refreshTokenState({ ...base, revokedAt: now }, now, 24)).toBe('reused');
  });

  it('expires after the absolute 7-day lifetime', () => {
    expect(refreshTokenState({ ...base, expiresAt: new Date(now.getTime() - 1) }, now, 24)).toBe('expired');
  });

  it('expires after 24h idle', () => {
    expect(refreshTokenState({ ...base, lastUsedAt: new Date(now.getTime() - 25 * 3_600_000) }, now, 24)).toBe(
      'idle',
    );
  });
});

describe('password policy (FR-002)', () => {
  it.each([
    ['Password1234', true],
    ['abcdefghij1', true],
    ['short1', false],
    ['onlyletterslong', false],
    ['1234567890123', false],
    ['A1' + 'x'.repeat(127), false],
  ])('%s → %s', (pw, ok) => expect(meetsPasswordPolicy(pw)).toBe(ok));
});
