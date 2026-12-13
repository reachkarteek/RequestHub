import type { Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  teamId: string | null;
  tokenVersion: number;
  mustChangePassword: boolean;
}

export const STAFF_ROLES: Role[] = ['ANALYST', 'TEAM_LEAD', 'ADMIN'];
export const isStaff = (u: Pick<AuthUser, 'role'>) => u.role !== 'REQUESTER';
