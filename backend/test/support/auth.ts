import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { PrismaClient, Role, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

export const TEST_PASSWORD = 'Password1234';
let hashCache: string | undefined;

export interface TestUser {
  user: User;
  token: string;
  auth: { Authorization: string };
}

export function signFor(user: Pick<User, 'id' | 'role' | 'tokenVersion'>): string {
  return new JwtService().sign(
    { sub: user.id, role: user.role, tv: user.tokenVersion },
    { secret: process.env.JWT_ACCESS_SECRET!, expiresIn: 900, algorithm: 'HS256' },
  );
}

/** Creates an ACTIVE user with the given role and returns a bearer token for it. */
export async function createUser(
  prisma: PrismaClient,
  role: Role,
  overrides: Partial<User> = {},
): Promise<TestUser> {
  hashCache ??= await bcrypt.hash(TEST_PASSWORD, 4);
  let teamId = overrides.teamId;
  if (teamId === undefined && role !== 'REQUESTER') {
    teamId = (await prisma.team.findFirstOrThrow({ where: { name: 'Service Desk' } })).id;
  }
  const user = await prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@test.local`,
      displayName: `${role} user`,
      passwordHash: hashCache,
      role,
      status: 'ACTIVE',
      ...overrides,
      teamId: teamId ?? null,
    } as never,
  });
  const token = signFor(user);
  return { user, token, auth: { Authorization: `Bearer ${token}` } };
}
