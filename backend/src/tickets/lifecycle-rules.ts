import type { Role, TicketStatus } from '@prisma/client';

/**
 * Declarative ticket state machine (Constitution Principle I, FR-013) — mirrors the
 * transition table in specs/001-service-request-portal/data-model.md. Reassignment is NOT a
 * transition (FR-014) and is handled by AssignmentService.
 */
export type TransitionAction = 'start' | 'request_info' | 'resume' | 'resolve' | 'close' | 'reopen';
export type ActorKind = 'assignee' | 'teamLead' | 'admin' | 'requester' | 'system';

export interface TransitionRule {
  action: TransitionAction;
  from: TicketStatus;
  to: TicketStatus;
  actors: ActorKind[];
  requiresComment?: boolean;
}

export const TRANSITIONS: TransitionRule[] = [
  { action: 'start', from: 'ASSIGNED', to: 'IN_PROGRESS', actors: ['assignee', 'teamLead', 'admin'] },
  { action: 'request_info', from: 'IN_PROGRESS', to: 'PENDING_USER', actors: ['assignee', 'teamLead'], requiresComment: true },
  { action: 'resume', from: 'PENDING_USER', to: 'IN_PROGRESS', actors: ['system', 'assignee'] },
  { action: 'resolve', from: 'IN_PROGRESS', to: 'RESOLVED', actors: ['assignee', 'teamLead'], requiresComment: true },
  { action: 'close', from: 'RESOLVED', to: 'CLOSED', actors: ['requester', 'system', 'admin'] },
  { action: 'reopen', from: 'RESOLVED', to: 'IN_PROGRESS', actors: ['requester', 'teamLead'] },
];

export const ALL_ACTIONS: TransitionAction[] = ['start', 'request_info', 'resume', 'resolve', 'close', 'reopen'];

export interface ActorContext {
  id: string;
  role: Role;
  teamId: string | null;
}

export interface TicketContext {
  status: TicketStatus;
  requesterId: string;
  assigneeId: string | null;
  teamId: string;
}

/** Which actor kinds does this user represent for this ticket? `null` actor = system. */
export function actorKinds(actor: ActorContext | null, t: TicketContext): Set<ActorKind> {
  const kinds = new Set<ActorKind>();
  if (!actor) {
    kinds.add('system');
    return kinds;
  }
  if (t.assigneeId === actor.id) kinds.add('assignee');
  if (actor.role === 'TEAM_LEAD' && actor.teamId === t.teamId) kinds.add('teamLead');
  if (actor.role === 'ADMIN') kinds.add('admin');
  if (t.requesterId === actor.id) kinds.add('requester');
  return kinds;
}

export type Evaluation =
  | { ok: true; rule: TransitionRule }
  | { ok: false; reason: 'invalid'; message: string }
  | { ok: false; reason: 'forbidden'; message: string };

/** Decides whether `actor` may perform `action` on a ticket in its current state. */
export function evaluate(actor: ActorContext | null, t: TicketContext, action: TransitionAction): Evaluation {
  const rule = TRANSITIONS.find((r) => r.action === action && r.from === t.status);
  if (!rule) {
    return { ok: false, reason: 'invalid', message: `Cannot ${action.replace('_', ' ')} a ticket that is ${t.status}.` };
  }
  const kinds = actorKinds(actor, t);
  if (!rule.actors.some((a) => kinds.has(a))) {
    return { ok: false, reason: 'forbidden', message: `You are not allowed to ${action.replace('_', ' ')} this ticket.` };
  }
  return { ok: true, rule };
}

/** Actions the user can perform now (excludes system-only automation). */
export function allowedActions(actor: ActorContext, t: TicketContext): TransitionAction[] {
  return ALL_ACTIONS.filter((a) => evaluate(actor, t, a).ok);
}
