import { HttpStatus } from '@nestjs/common';
import { Enum, EnumType } from 'ts-jenum';

@Enum('code')
export class UserExceptionCode extends EnumType<UserExceptionCode>() {
  static readonly INVALID_GUEST_TOKEN = new UserExceptionCode(
    HttpStatus.UNAUTHORIZED,
    'UEC001',
    'INVALID_GUEST_TOKEN',
    '게스트 토큰이 올바르지 않습니다. 게스트를 새로 만들어주세요.',
  );

  static readonly USER_INACTIVE = new UserExceptionCode(
    HttpStatus.FORBIDDEN,
    'UEC002',
    'USER_INACTIVE',
    '사용할 수 없는 사용자입니다.',
  );

  private constructor(
    readonly httpStatus: number,
    readonly code: string,
    readonly errorString: string,
    readonly message: string,
  ) {
    super();
  }
}
