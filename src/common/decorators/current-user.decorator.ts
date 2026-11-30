import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AppUser } from '../../domain/user/domain/app-user.entity.js';

/** 인증 가드가 요청에 붙여 둔 사용자(게스트 또는 회원) */
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): AppUser => {
    return ctx.switchToHttp().getRequest().user;
  },
);
