import { Module } from '@nestjs/common';
import { UserService } from './application/user.service.js';
import { UserController } from './presentation/user.controller.js';
import { GuestAuthGuard } from './common/guard/guest-auth.guard.js';

@Module({
  controllers: [UserController],
  providers: [UserService, GuestAuthGuard],
  exports: [UserService, GuestAuthGuard],
})
export class UserModule {}
