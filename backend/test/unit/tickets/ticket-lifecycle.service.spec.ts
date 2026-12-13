import type { TicketStatus } from '@prisma/client';
import {
  ALL_ACTIONS, allowedActions, evaluate, TRANSITIONS, type ActorContext, type TransitionAction,
} from '../../../src/tickets/lifecycle-rules';

const STATUSES: TicketStatus[] = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER', 'RESOLVED', 'CLOSED'];

const ticket = (status: TicketStatus) => ({ status, requesterId: 'req', assigneeId: 'anl', teamId: 'teamA' });
const assignee: ActorContext = { id: 'anl', role: 'ANALYST', teamId: 'teamA' };
const otherAnalyst: ActorContext = { id: 'anl2', role: 'ANALYST', teamId: 'teamA' };
const lead: ActorContext = { id: 'tl', role: 'TEAM_LEAD', teamId: 'teamA' };
const otherLead: ActorContext = { id: 'tl2', role: 'TEAM_LEAD', teamId: 'teamB' };
const admin: ActorContext = { id: 'adm', role: 'ADMIN', teamId: null };
const requester: ActorContext = { id: 'req', role: 'REQUESTER', teamId: null };

/** Expected table from data-model.md: action → [from, to, allowed actors]. */
const TABLE: Record<TransitionAction, [TicketStatus, TicketStatus, (ActorContext | null)[], (ActorContext | null)[]]> = {
  start: ['ASSIGNED', 'IN_PROGRESS', [assignee, lead, admin], [otherAnalyst, otherLead, requester, null]],
  request_info: ['IN_PROGRESS', 'PENDING_USER', [assignee, lead], [admin, requester, otherAnalyst, null]],
  resume: ['PENDING_USER', 'IN_PROGRESS', [null, assignee], [lead, admin, requester]],
  resolve: ['IN_PROGRESS', 'RESOLVED', [assignee, lead], [admin, requester, otherLead, null]],
  close: ['RESOLVED', 'CLOSED', [requester, null, admin], [assignee, lead]],
  reopen: ['RESOLVED', 'IN_PROGRESS', [requester, lead], [assignee, admin, null]],
};

describe('ticket lifecycle rules (FR-013)', () => {
  it('declares exactly the transitions in the data model', () => {
    expect(TRANSITIONS.map((r) => [r.action, r.from, r.to])).toEqual(
      ALL_ACTIONS.map((a) => [a, TABLE[a][0], TABLE[a][1]]),
    );
  });

  for (const action of ALL_ACTIONS) {
    const [from, to, allowed, denied] = TABLE[action];
    describe(action, () => {
      it.each(allowed.map((a) => [a?.id ?? 'system', a]))(`%s may ${action} from ${from}`, (_n, actor) => {
        const v = evaluate(actor as ActorContext | null, ticket(from), action);
        expect(v.ok).toBe(true);
        if (v.ok) expect(v.rule.to).toBe(to);
      });

      it.each(denied.map((a) => [a?.id ?? 'system', a]))(`%s may not ${action}`, (_n, actor) => {
        const v = evaluate(actor as ActorContext | null, ticket(from), action);
        expect(v).toMatchObject({ ok: false, reason: 'forbidden' });
      });

      it.each(STATUSES.filter((s) => s !== from))(`is invalid from %s`, (s) => {
        expect(evaluate(admin, ticket(s), action)).toMatchObject({ ok: false, reason: 'invalid' });
      });
    });
  }

  it('CLOSED is terminal', () => {
    for (const a of ALL_ACTIONS) expect(evaluate(admin, ticket('CLOSED'), a).ok).toBe(false);
  });

  it('request_info and resolve require a comment', () => {
    const needs = TRANSITIONS.filter((r) => r.requiresComment).map((r) => r.action);
    expect(needs.sort()).toEqual(['request_info', 'resolve']);
  });

  it('there is no reassignment transition (FR-014)', () => {
    expect(TRANSITIONS.some((r) => r.to === 'ASSIGNED')).toBe(false);
  });

  it('allowedActions lists only what the user can do now', () => {
    expect(allowedActions(assignee, ticket('IN_PROGRESS')).sort()).toEqual(['request_info', 'resolve']);
    expect(allowedActions(requester, ticket('RESOLVED')).sort()).toEqual(['close', 'reopen']);
    expect(allowedActions(requester, ticket('IN_PROGRESS'))).toEqual([]);
  });
});
