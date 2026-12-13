import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshCookie } from './refresh-cookie';

@Module({
  controllers: [AuthController],
  providers: [AuthService, RefreshCookie],
  exports: [AuthService, RefreshCookie],
})
export class AuthModule {}
