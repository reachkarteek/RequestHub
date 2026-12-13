import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import { AppConfig } from '../common/config/app-config';

export interface AccessClaims {
  sub: string;
  role: Role;
  tv: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL');
  }

  signAccess(claims: AccessClaims): string {
    return this.jwt.sign(claims, {
      secret: this.config.get('JWT_ACCESS_SECRET'),
      expiresIn: this.accessTtlSeconds,
      algorithm: 'HS256',
    });
  }

  verifyAccess(token: string): AccessClaims | null {
    try {
      const c = this.jwt.verify<AccessClaims>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
      });
      return typeof c.sub === 'string' && typeof c.tv === 'number' ? c : null;
    } catch {
      return null;
    }
  }

  /** Opaque 256-bit random token (base64url). */
  static randomToken(): string {
    return randomBytes(32).toString('base64url');
  }

  static hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
