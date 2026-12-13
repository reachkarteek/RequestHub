import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { registerDecorator, ValidationOptions } from 'class-validator';

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
const POLICY = /^(?=.*[A-Za-z])(?=.*\d).+$/;

/** "at least 10 characters, including letters and numbers", max 128 (FR-002). */
export function meetsPasswordPolicy(pw: unknown): pw is string {
  return typeof pw === 'string' && pw.length >= PASSWORD_MIN && pw.length <= PASSWORD_MAX && POLICY.test(pw);
}

export function IsStrongPassword(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isStrongPassword',
      target: object.constructor,
      propertyName,
      options: {
        message: `password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters and include letters and numbers`,
        ...options,
      },
      validator: { validate: meetsPasswordPolicy },
    });
}

@Injectable()
export class PasswordService {
  static readonly COST = 12;
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, PasswordService.COST);
  }
  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
