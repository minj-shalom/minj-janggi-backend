import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerLimitDetail } from '@nestjs/throttler';
import { CommonExceptionCode } from '../../common/exceptions/error-codes/common.exception.codes.js';
import { BusinessException } from '../../common/exceptions/exception/business.exception.js';

/** 한도를 넘으면 429 + Retry-After 헤더 + 공통 오류 형식으로 응답 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const response = context.switchToHttp().getResponse();
    response.header(
      'Retry-After',
      String(detail.timeToBlockExpire || detail.timeToExpire),
    );
    throw new BusinessException(CommonExceptionCode.TOO_MANY_REQUESTS);
  }
}
