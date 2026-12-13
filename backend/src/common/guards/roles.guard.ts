import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { IS_PUBLIC } from '../decorators/public.decorator';
import { ForbiddenError } from '../errors/domain-errors';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../auth-user';

/** Enforces @Roles(); denials are written to the audit log (FR-010). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (!roles || roles.length === 0) return true;
    const req = ctx.switchToHttp().getRequest();
    const user: AuthUser | undefined = req.user;
    if (user && roles.includes(user.role)) return true;
    await this.audit.accessDenied(user, 'endpoint', `${req.method} ${req.route?.path ?? req.url}`);
    throw new ForbiddenError('Your role does not permit this action.');
  }
}
