import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TokenService } from './token.service';
import { PasswordService } from './password.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [TokenService, PasswordService],
  exports: [TokenService, PasswordService],
})
export class AuthCoreModule {}
