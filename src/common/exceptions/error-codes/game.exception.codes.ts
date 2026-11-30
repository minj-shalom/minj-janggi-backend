import { HttpStatus } from '@nestjs/common';
import { Enum, EnumType } from 'ts-jenum';

@Enum('code')
export class GameExceptionCode extends EnumType<GameExceptionCode>() {
  static readonly GAME_NOT_FOUND = new GameExceptionCode(
    HttpStatus.NOT_FOUND,
    'GEC001',
    'GAME_NOT_FOUND',
    '대국을 찾을 수 없습니다.',
  );

  static readonly INVALID_GAME = new GameExceptionCode(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'GEC002',
    'INVALID_GAME',
    '장기 규칙에 맞지 않는 대국입니다.',
  );

  static readonly GAME_ID_CONFLICT = new GameExceptionCode(
    HttpStatus.CONFLICT,
    'GEC003',
    'GAME_ID_CONFLICT',
    '이미 사용된 대국 ID 입니다.',
  );

  static readonly GAME_SETTINGS_IMMUTABLE = new GameExceptionCode(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'GEC004',
    'GAME_SETTINGS_IMMUTABLE',
    '시작한 대국의 난이도 · 상차림 · 시간 규칙은 바꿀 수 없습니다.',
  );

  static readonly INVALID_POSITION = new GameExceptionCode(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'GEC005',
    'INVALID_POSITION',
    '장기 규칙상 있을 수 없는 국면입니다.',
  );

  static readonly REFERENCE_NOT_FOUND = new GameExceptionCode(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'GEC006',
    'REFERENCE_NOT_FOUND',
    '등록되지 않은 난이도 · 상차림 · 시간 규칙입니다.',
  );

  static readonly ENGINE_BUSY = new GameExceptionCode(
    HttpStatus.SERVICE_UNAVAILABLE,
    'GEC007',
    'ENGINE_BUSY',
    '엔진이 바쁩니다. 잠시 후 다시 시도해주세요.',
  );

  static readonly NO_LEGAL_MOVE = new GameExceptionCode(
    HttpStatus.CONFLICT,
    'GEC008',
    'NO_LEGAL_MOVE',
    '둘 수 있는 수가 없는 국면입니다. (외통 또는 교착)',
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
