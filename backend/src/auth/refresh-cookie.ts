import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppConfig } from '../common/config/app-config';

export const REFRESH_COOKIE = 'srmp_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/** Refresh token cookie: HttpOnly, SameSite=Strict, scoped to the auth path (research R3). */
@Injectable()
export class RefreshCookie {
  constructor(private readonly config: AppConfig) {}

  set(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      maxAge: this.config.get('REFRESH_TTL_DAYS') * 86_400_000,
    });
  }

  read(req: Request): string | undefined {
    return req.cookies?.[REFRESH_COOKIE];
  }

  clear(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  }
}
