import type { Attachment, Category, Comment, Priority, Team, Ticket, User } from '@prisma/client';
import { toTeamDto, toUserRef } from '../users/user.mapper';

export const TICKET_INCLUDE = {
  priority: true,
  category: true,
  team: true,
  requester: { select: { id: true, displayName: true } },
  assignee: { select: { id: true, displayName: true } },
} as const;

export type TicketWithRefs = Ticket & {
  priority: Priority;
  category: Category | null;
  team: Team;
  requester: Pick<User, 'id' | 'displayName'>;
  assignee: Pick<User, 'id' | 'displayName'> | null;
};

export type CommentWithRefs = Comment & {
  author: Pick<User, 'id' | 'displayName'> | null;
  attachments: Attachment[];
};

export interface SlaInfo {
  state: 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'PAUSED' | 'MET';
  responseDueAt: string;
  resolutionDueAt: string;
  firstRespondedAt: string | null;
  remainingSeconds: number | null;
}

export const toAttachmentDto = (a: Attachment) => ({
  id: a.id,
  fileName: a.fileName,
  mimeType: a.mimeType,
  sizeBytes: a.sizeBytes,
});

export const toCategoryDto = (c: Category) => ({ id: c.id, name: c.name, teamId: c.teamId, active: c.active });

export function toCommentDto(c: CommentWithRefs) {
  return {
    id: c.id,
    author: c.author ? toUserRef(c.author) : null,
    body: c.body,
    visibility: c.visibility,
    source: c.source,
    attachments: c.attachments.map(toAttachmentDto),
    createdAt: c.createdAt.toISOString(),
  };
}

export function toTicketSummary(t: TicketWithRefs, sla?: SlaInfo) {
  return {
    id: t.id,
    reference: t.reference,
    title: t.title,
    status: t.status,
    priority: { code: t.priority.code, name: t.priority.name },
    category: t.category ? toCategoryDto(t.category) : null,
    requester: toUserRef(t.requester),
    assignee: t.assignee ? toUserRef(t.assignee) : null,
    ...(sla ? { sla } : {}),
    needsReassignment: t.needsReassignment,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function toTicketDetail(
  t: TicketWithRefs,
  extras: {
    comments: CommentWithRefs[];
    attachments: Attachment[];
    allowedActions: string[];
    sla?: SlaInfo;
  },
) {
  return {
    ...toTicketSummary(t, extras.sla),
    description: t.description,
    source: t.source,
    team: toTeamDto(t.team),
    sentiment: t.sentiment ?? null,
    version: t.version,
    comments: extras.comments.map(toCommentDto),
    attachments: extras.attachments.map(toAttachmentDto),
    allowedActions: extras.allowedActions,
  };
}
