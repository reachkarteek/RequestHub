import { Injectable } from '@nestjs/common';
import type { Prisma, Ticket } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ForbiddenError } from '../common/errors/domain-errors';
import { isStaff, type AuthUser } from '../common/auth-user';

type TicketScope = Pick<Ticket, 'id' | 'requesterId' | 'assigneeId' | 'teamId'>;

/**
 * Resource-scoped access rules (FR-008, FR-009): requesters see their own tickets; analysts and
 * team leads see their team's tickets plus tickets assigned to or raised by them; admins see all.
 * Every denial is audited (FR-010).
 */
@Injectable()
export class TicketAccessPolicy {
  constructor(private readonly audit: AuditService) {}

  static canView(user: AuthUser, t: TicketScope): boolean {
    switch (user.role) {
      case 'ADMIN':
        return true;
      case 'REQUESTER':
        return t.requesterId === user.id;
      default:
        return (
          (!!user.teamId && t.teamId === user.teamId) || t.assigneeId === user.id || t.requesterId === user.id
        );
    }
  }

  static scopeWhere(user: AuthUser): Prisma.TicketWhereInput {
    switch (user.role) {
      case 'ADMIN':
        return {};
      case 'REQUESTER':
        return { requesterId: user.id };
      default:
        return {
          OR: [
            ...(user.teamId ? [{ teamId: user.teamId }] : []),
            { assigneeId: user.id },
            { requesterId: user.id },
          ],
        };
    }
  }

  static canSeeInternal(user: AuthUser): boolean {
    return isStaff(user);
  }

  canView(user: AuthUser, t: TicketScope): boolean {
    return TicketAccessPolicy.canView(user, t);
  }

  canComment(user: AuthUser, t: TicketScope): boolean {
    return TicketAccessPolicy.canView(user, t);
  }

  canSeeInternal(user: AuthUser): boolean {
    return TicketAccessPolicy.canSeeInternal(user);
  }

  scopeWhere(user: AuthUser): Prisma.TicketWhereInput {
    return TicketAccessPolicy.scopeWhere(user);
  }

  /** Throws 403 and writes an `access.denied` audit entry when the user may not view. */
  async assertCanView(user: AuthUser, t: TicketScope): Promise<void> {
    if (TicketAccessPolicy.canView(user, t)) return;
    await this.audit.accessDenied(user, 'ticket', t.id);
    throw new ForbiddenError('You do not have access to this ticket.');
  }
}
