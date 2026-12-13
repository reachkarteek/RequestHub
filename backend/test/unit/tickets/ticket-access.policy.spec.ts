import { TicketAccessPolicy } from '../../../src/tickets/ticket-access.policy';
import type { AuthUser } from '../../../src/common/auth-user';
import { ForbiddenError } from '../../../src/common/errors/domain-errors';

const user = (role: AuthUser['role'], id: string, teamId: string | null = null): AuthUser => ({
  id,
  role,
  teamId,
  email: `${id}@x`,
  displayName: id,
  tokenVersion: 0,
  mustChangePassword: false,
});

const ticket = { id: 't1', requesterId: 'req1', assigneeId: 'anl2', teamId: 'teamA' };

describe('TicketAccessPolicy (FR-008, FR-009)', () => {
  it('requesters see only their own tickets', () => {
    expect(TicketAccessPolicy.canView(user('REQUESTER', 'req1'), ticket)).toBe(true);
    expect(TicketAccessPolicy.canView(user('REQUESTER', 'req2'), ticket)).toBe(false);
  });

  it('analysts see their team queue and tickets assigned to them', () => {
    expect(TicketAccessPolicy.canView(user('ANALYST', 'anl1', 'teamA'), ticket)).toBe(true);
    expect(TicketAccessPolicy.canView(user('ANALYST', 'anl2', 'teamB'), ticket)).toBe(true);
    expect(TicketAccessPolicy.canView(user('ANALYST', 'anl3', 'teamB'), ticket)).toBe(false);
  });

  it('team leads see all tickets of their team only', () => {
    expect(TicketAccessPolicy.canView(user('TEAM_LEAD', 'tl1', 'teamA'), ticket)).toBe(true);
    expect(TicketAccessPolicy.canView(user('TEAM_LEAD', 'tl2', 'teamB'), ticket)).toBe(false);
  });

  it('admins see everything', () => {
    expect(TicketAccessPolicy.canView(user('ADMIN', 'adm', null), ticket)).toBe(true);
  });

  it('only staff can see internal notes', () => {
    expect(TicketAccessPolicy.canSeeInternal(user('REQUESTER', 'r'))).toBe(false);
    expect(TicketAccessPolicy.canSeeInternal(user('ANALYST', 'a', 't'))).toBe(true);
  });

  it('scopeWhere mirrors canView', () => {
    expect(TicketAccessPolicy.scopeWhere(user('ADMIN', 'a'))).toEqual({});
    expect(TicketAccessPolicy.scopeWhere(user('REQUESTER', 'r1'))).toEqual({ requesterId: 'r1' });
    expect(TicketAccessPolicy.scopeWhere(user('ANALYST', 'a1', 'teamA'))).toEqual({
      OR: [{ teamId: 'teamA' }, { assigneeId: 'a1' }, { requesterId: 'a1' }],
    });
  });

  it('assertCanView audits and throws on denial', async () => {
    const audit = { accessDenied: jest.fn() };
    const policy = new TicketAccessPolicy(audit as never);
    await expect(policy.assertCanView(user('REQUESTER', 'req2'), ticket)).rejects.toBeInstanceOf(ForbiddenError);
    expect(audit.accessDenied).toHaveBeenCalledWith(expect.objectContaining({ id: 'req2' }), 'ticket', 't1');
  });
});
