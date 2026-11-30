import { HttpStatus } from '@nestjs/common';
import { Enum, EnumType } from 'ts-jenum';

@Enum('code')
export class CommonExceptionCode extends EnumType<CommonExceptionCode>() {
  static readonly VALIDATION_ERROR = new CommonExceptionCode(
    HttpStatus.BAD_REQUEST,
    'CEC001',
    'VALIDATION_ERROR',
    '요청 값이 올바르지 않습니다.',
  );

  static readonly NOT_AUTHENTICATED = new CommonExceptionCode(
    HttpStatus.UNAUTHORIZED,
    'CEC002',
    'NOT_AUTHENTICATED',
    '인증이 필요합니다.',
  );

  static readonly FORBIDDEN = new CommonExceptionCode(
    HttpStatus.FORBIDDEN,
    'CEC003',
    'FORBIDDEN',
    '접근 권한이 없습니다.',
  );

  static readonly NOT_FOUND = new CommonExceptionCode(
    HttpStatus.NOT_FOUND,
    'CEC004',
    'NOT_FOUND',
    '요청한 데이터를 찾을 수 없습니다.',
  );

  static readonly CONFLICT = new CommonExceptionCode(
    HttpStatus.CONFLICT,
    'CEC005',
    'CONFLICT',
    '요청이 현재 상태와 충돌합니다.',
  );

  static readonly PAYLOAD_TOO_LARGE = new CommonExceptionCode(
    HttpStatus.PAYLOAD_TOO_LARGE,
    'CEC006',
    'PAYLOAD_TOO_LARGE',
    '요청 크기가 너무 큽니다.',
  );

  static readonly TOO_MANY_REQUESTS = new CommonExceptionCode(
    HttpStatus.TOO_MANY_REQUESTS,
    'CEC007',
    'TOO_MANY_REQUESTS',
    '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
  );

  static readonly INTERNAL_ERROR = new CommonExceptionCode(
    HttpStatus.INTERNAL_SERVER_ERROR,
    'CEC008',
    'INTERNAL_ERROR',
    '요청을 처리하는 중 오류가 발생했습니다.',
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
