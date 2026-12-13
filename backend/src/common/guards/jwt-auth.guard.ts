import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { TokenService } from '../../auth/token.service';
import { ALLOW_PENDING_PASSWORD, IS_PUBLIC } from '../decorators/public.decorator';
import { PasswordChangeRequiredError, UnauthorizedError } from '../errors/domain-errors';
import { RequestContext } from '../request-context/request-context';
import type { AuthUser } from '../auth-user';

/** Global, deny-by-default bearer authentication (Constitution Principle II). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedError('Missing bearer token.');
    const claims = this.tokens.verifyAccess(header.slice(7));
    if (!claims) throw new UnauthorizedError('Invalid or expired access token.');

    const user = await this.prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.tv) {
      throw new UnauthorizedError('Session is no longer valid.');
    }
    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      teamId: user.teamId,
      tokenVersion: user.tokenVersion,
      mustChangePassword: user.mustChangePassword,
    };
    req.user = authUser;
    RequestContext.setUser(authUser);

    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets)) {
      throw new PasswordChangeRequiredError('You must change your password before continuing.');
    }
    return true;
  }
}
