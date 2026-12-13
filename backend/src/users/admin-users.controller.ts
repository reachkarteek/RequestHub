import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/auth-user';
import { AdminUsersService } from './admin-users.service';
import { CreateUserDto, ListUsersQuery, ResetPasswordAdminDto, UpdateUserDto } from './dto/admin-user.dto';

@Controller('admin/users')
@Roles('ADMIN')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@Query() q: ListUsersQuery) {
    return this.users.list(q);
  }

  @Post()
  @HttpCode(201)
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':userId')
  update(@CurrentUser() actor: AuthUser, @Param('userId', new ParseUUIDPipe()) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(actor, id, dto);
  }

  @Post(':userId/reset-password')
  @HttpCode(204)
  async reset(@Param('userId', new ParseUUIDPipe()) id: string, @Body() dto: ResetPasswordAdminDto) {
    await this.users.resetPassword(id, dto.temporaryPassword);
  }
}
