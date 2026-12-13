export type NotificationEvent =
  | 'ticket.created'
  | 'ticket.assigned'
  | 'ticket.status_changed'
  | 'comment.public_added'
  | 'sla.at_risk'
  | 'sla.breached'
  | 'auth.verify_email'
  | 'auth.password_reset'
  | 'ticket.needs_reassignment';

/** Always sent regardless of user preferences (FR-023). */
export const ESSENTIAL_EVENTS: ReadonlySet<NotificationEvent> = new Set([
  'auth.verify_email',
  'auth.password_reset',
  'sla.at_risk',
  'sla.breached',
  'ticket.needs_reassignment',
]);

export const OPTIONAL_EVENTS: NotificationEvent[] = [
  'ticket.created',
  'ticket.assigned',
  'ticket.status_changed',
  'comment.public_added',
];

export const isEssential = (e: NotificationEvent) => ESSENTIAL_EVENTS.has(e);
