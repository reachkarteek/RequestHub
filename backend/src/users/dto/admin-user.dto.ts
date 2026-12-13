import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { Role, UserStatus } from '@prisma/client';
import { IsStrongPassword } from '../../auth/password.service';
import { PaginationQuery } from '../../common/pagination/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class ListUsersQuery extends PaginationQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
}

export class CreateUserDto {
  @Transform(trimLower) @IsEmail() @MaxLength(254) email: string;
  @Transform(trim) @IsString() @Length(1, 100) displayName: string;
  @IsEnum(Role) role: Role;
  @IsOptional() @IsUUID() teamId?: string;
  @IsStrongPassword() temporaryPassword: string;
}

export class UpdateUserDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 100) displayName?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() teamId?: string | null;
  @IsOptional() @IsIn(['ACTIVE', 'DEACTIVATED']) status?: 'ACTIVE' | 'DEACTIVATED';
}

export class ResetPasswordAdminDto {
  @IsStrongPassword() temporaryPassword: string;
}
