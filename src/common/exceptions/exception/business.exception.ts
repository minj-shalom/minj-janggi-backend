import { HttpException } from '@nestjs/common';
import { CommonExceptionCode } from '../error-codes/common.exception.codes.js';
import { GameExceptionCode } from '../error-codes/game.exception.codes.js';
import { UserExceptionCode } from '../error-codes/user.exception.codes.js';

type ExceptionCode =
  CommonExceptionCode | UserExceptionCode | GameExceptionCode;

export class BusinessException extends HttpException {
  constructor(exceptionCode: ExceptionCode, message?: string) {
    super(
      {
        statusCode: exceptionCode.httpStatus,
        errorCode: exceptionCode.code,
        errorDesc: exceptionCode.errorString,
        message: message || exceptionCode.message,
      },
      exceptionCode.httpStatus,
    );
  }
}
