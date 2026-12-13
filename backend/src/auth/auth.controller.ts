import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AllowWhilePasswordChangePending, Public } from '../common/decorators/public.decorator';
import { UnauthorizedError } from '../common/errors/domain-errors';
import { AuthService, ClientMeta, SessionResult } from './auth.service';
import { RefreshCookie } from './refresh-cookie';
import { EmailDto, LoginDto, RegisterDto, ResetPasswordDto, TokenDto } from './dto/auth.dto';

const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.header('user-agent') });

/** Rate-limited per client IP (AUTH_RATE_LIMIT_PER_MINUTE, default 20/min). */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookie: RefreshCookie,
  ) {}

  private respond(res: Response, s: SessionResult) {
    this.cookie.set(res, s.refreshToken);
    return { accessToken: s.accessToken, expiresIn: s.expiresIn, user: s.user };
  }

  @Public()
  @Post('register')
  @HttpCode(202)
  async register(@Body() dto: RegisterDto) {
    await this.auth.register(dto);
    return { message: 'If the address can be registered, a confirmation email has been sent.' };
  }

  @Public()
  @Post('verify-email')
  @HttpCode(204)
  async verify(@Body() dto: TokenDto) {
    await this.auth.verifyEmail(dto.token);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(202)
  async resend(@Body() dto: EmailDto) {
    await this.auth.resendVerification(dto.email);
    return { message: 'If the account is awaiting confirmation, a new link has been sent.' };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(dto.email, dto.password, meta(req)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // CSRF defence for the cookie-authenticated endpoint (research R3).
    if (req.header('x-requested-with') !== 'XMLHttpRequest') {
      throw new UnauthorizedError('Missing X-Requested-With header.');
    }
    try {
      return this.respond(res, await this.auth.refresh(this.cookie.read(req), meta(req)));
    } catch (e) {
      this.cookie.clear(res);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(204)
  @AllowWhilePasswordChangePending()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie.read(req));
    this.cookie.clear(res);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  async forgot(@Body() dto: EmailDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'If an account exists for that address, a reset link has been sent.' };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.newPassword);
  }
}
