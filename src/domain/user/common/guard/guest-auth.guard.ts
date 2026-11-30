import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { createHash } from 'node:crypto';
import { AppUser } from '../../domain/app-user.entity.js';
import { BasicStatusEnum } from '../../../../common/status/BasicStatusEnum.js';
import { BusinessException } from '../../../../common/exceptions/exception/business.exception.js';
import { UserExceptionCode } from '../../../../common/exceptions/error-codes/user.exception.codes.js';

/** 게스트 토큰은 DB 에 해시로만 저장하므로 같은 방식으로 해시해서 찾습니다. */
export const hashGuestToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** 마지막 활동 시각을 갱신하는 최소 간격 (요청마다 쓰지 않도록) */
const LAST_SEEN_INTERVAL_MS = 60_000;

/** `Authorization: Bearer <게스트 토큰>` 으로 사용자를 찾아 요청에 붙입니다. */
@Injectable()
export class GuestAuthGuard implements CanActivate {
  constructor(private readonly em: EntityManager) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const match = /^Bearer (.+)$/.exec(request.headers.authorization ?? '');
    if (!match)
      throw new BusinessException(UserExceptionCode.INVALID_GUEST_TOKEN);

    const user = await this.em.findOne(AppUser, {
      guest_token_hash: hashGuestToken(match[1].trim()),
      deleted_at: null,
    });
    if (!user)
      throw new BusinessException(UserExceptionCode.INVALID_GUEST_TOKEN);
    if (user.status !== BasicStatusEnum.ACTIVE)
      throw new BusinessException(UserExceptionCode.USER_INACTIVE);

    const now = Date.now();
    if (
      !user.last_seen_at ||
      now - user.last_seen_at.getTime() > LAST_SEEN_INTERVAL_MS
    ) {
      await this.em.nativeUpdate(
        AppUser,
        { id: user.id },
        { last_seen_at: new Date(now) },
      );
    }
    request.user = user;
    return true;
  }
}
