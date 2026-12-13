import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../../../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../src/common/guards/roles.guard';
import {
  ALLOW_PENDING_PASSWORD,
  IS_PUBLIC,
} from '../../../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../../../src/common/decorators/roles.decorator';
import {
  ForbiddenError,
  PasswordChangeRequiredError,
  UnauthorizedError,
} from '../../../src/common/errors/domain-errors';

function ctx(req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function reflectorWith(meta: Record<string, unknown>): Reflector {
  return { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
}

const activeUser = {
  id: 'u1',
  email: 'a@b.c',
  displayName: 'A',
  role: 'ANALYST',
  teamId: 't1',
  tokenVersion: 3,
  mustChangePassword: false,
  status: 'ACTIVE',
};

describe('JwtAuthGuard', () => {
  const tokens = { verifyAccess: jest.fn() };
  const prisma = { user: { findUnique: jest.fn() } };
  const make = (meta: Record<string, unknown> = {}) =>
    new JwtAuthGuard(reflectorWith(meta), tokens as never, prisma as never);

  beforeEach(() => jest.resetAllMocks());

  it('allows @Public() endpoints without a token', async () => {
    await expect(make({ [IS_PUBLIC]: true }).canActivate(ctx({ headers: {} }))).resolves.toBe(true);
  });

  it('denies by default when no bearer token is present', async () => {
    await expect(make().canActivate(ctx({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('denies invalid tokens', async () => {
    tokens.verifyAccess.mockReturnValue(null);
    await expect(
      make().canActivate(ctx({ headers: { authorization: 'Bearer x' } })),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('denies when token_version does not match (session invalidated)', async () => {
    tokens.verifyAccess.mockReturnValue({ sub: 'u1', role: 'ANALYST', tv: 2 });
    prisma.user.findUnique.mockResolvedValue(activeUser);
    await expect(
      make().canActivate(ctx({ headers: { authorization: 'Bearer x' } })),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('denies non-ACTIVE users', async () => {
    tokens.verifyAccess.mockReturnValue({ sub: 'u1', role: 'ANALYST', tv: 3 });
    prisma.user.findUnique.mockResolvedValue({ ...activeUser, status: 'DEACTIVATED' });
    await expect(
      make().canActivate(ctx({ headers: { authorization: 'Bearer x' } })),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('attaches the user for valid tokens', async () => {
    tokens.verifyAccess.mockReturnValue({ sub: 'u1', role: 'ANALYST', tv: 3 });
    prisma.user.findUnique.mockResolvedValue(activeUser);
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer x' } };
    await expect(make().canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ id: 'u1', role: 'ANALYST', teamId: 't1' });
  });

  it('blocks users with a pending forced password change (FR-006)', async () => {
    tokens.verifyAccess.mockReturnValue({ sub: 'u1', role: 'ANALYST', tv: 3 });
    prisma.user.findUnique.mockResolvedValue({ ...activeUser, mustChangePassword: true });
    await expect(
      make().canActivate(ctx({ headers: { authorization: 'Bearer x' } })),
    ).rejects.toBeInstanceOf(PasswordChangeRequiredError);
  });

  it('allows endpoints marked as reachable during a pending password change', async () => {
    tokens.verifyAccess.mockReturnValue({ sub: 'u1', role: 'ANALYST', tv: 3 });
    prisma.user.findUnique.mockResolvedValue({ ...activeUser, mustChangePassword: true });
    await expect(
      make({ [ALLOW_PENDING_PASSWORD]: true }).canActivate(
        ctx({ headers: { authorization: 'Bearer x' } }),
      ),
    ).resolves.toBe(true);
  });
});

describe('RolesGuard', () => {
  const audit = { accessDenied: jest.fn() };
  const make = (meta: Record<string, unknown>) => new RolesGuard(reflectorWith(meta), audit as never);

  beforeEach(() => jest.resetAllMocks());

  it('allows when no roles are declared', async () => {
    await expect(make({}).canActivate(ctx({ user: activeUser }))).resolves.toBe(true);
  });

  it('allows matching roles', async () => {
    await expect(
      make({ [ROLES_KEY]: ['ANALYST', 'ADMIN'] }).canActivate(ctx({ user: activeUser })),
    ).resolves.toBe(true);
  });

  it('denies with 403 on role mismatch and audits the denial', async () => {
    await expect(
      make({ [ROLES_KEY]: ['ADMIN'] }).canActivate(
        ctx({ user: activeUser, method: 'GET', url: '/api/v1/audit' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(audit.accessDenied).toHaveBeenCalledWith(activeUser, 'endpoint', 'GET /api/v1/audit');
  });
});
