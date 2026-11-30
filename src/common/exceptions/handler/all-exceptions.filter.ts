import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { CommonExceptionCode } from '../error-codes/common.exception.codes.js';
import { AppLogger } from '../../logger/logger.service.js';
import { createRequestContext } from '../../request-context/util.js';

/** 처리하지 못한 오류를 BusinessException 과 같은 모양(statusCode · errorCode · errorDesc · message)으로 통일 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {
    this.logger.setContext(AllExceptionsFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse();
    const request = http.getRequest();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null && 'errorCode' in body) {
        response.status(status).json(body);
        return;
      }
      const message =
        typeof body === 'string'
          ? body
          : ((body as any)?.message ?? exception.message);
      response.status(status).json({
        statusCode: status,
        errorCode: null,
        errorDesc: exception.name,
        message: Array.isArray(message) ? message.join(', ') : message,
      });
      return;
    }

    const code = CommonExceptionCode.INTERNAL_ERROR;
    this.logger.error(createRequestContext(request), 'Unhandled exception', {
      error:
        exception instanceof Error
          ? { message: exception.message, stack: exception.stack }
          : exception,
    });
    response.status(code.httpStatus).json({
      statusCode: code.httpStatus,
      errorCode: code.code,
      errorDesc: code.errorString,
      message: code.message,
    });
  }
}
