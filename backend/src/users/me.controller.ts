import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AllowWhilePasswordChangePending } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/auth-user';
import { AuthService } from '../auth/auth.service';
import { RefreshCookie } from '../auth/refresh-cookie';
import { UsersService } from './users.service';
import { ChangePasswordDto, UpdateMeDto } from './dto/me.dto';

@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly cookie: RefreshCookie,
  ) {}

  @Get()
  @AllowWhilePasswordChangePending()
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(user, dto);
  }

  /** Changes the password, revokes all other sessions, and starts a fresh session cookie. */
  @Post('password')
  @HttpCode(204)
  @AllowWhilePasswordChangePending()
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const updated = await this.users.changePassword(user, dto.currentPassword, dto.newPassword);
    const session = await this.auth.startSession(updated, {
      ip: req.ip,
      userAgent: req.header('user-agent'),
    });
    this.cookie.set(res, session.refreshToken);
  }
}
