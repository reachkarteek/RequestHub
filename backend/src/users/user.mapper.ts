import type { Team, User } from '@prisma/client';

export const toTeamDto = (t: Team) => ({
  id: t.id,
  name: t.name,
  ...(t.description ? { description: t.description } : {}),
  active: t.active,
});

export const toUserRef = (u: Pick<User, 'id' | 'displayName'>) => ({
  id: u.id,
  displayName: u.displayName,
});

export function toUserDto(u: User & { team?: Team | null }) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    status: u.status,
    team: u.team ? toTeamDto(u.team) : null,
    mustChangePassword: u.mustChangePassword,
    notificationPrefs: (u.notificationPrefs ?? {}) as Record<string, boolean>,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  };
}
