import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { AppLogger } from '../logger/logger.service.js';
import { createRequestContext } from '../request-context/util.js';
import { BusinessException } from '../exceptions/exception/business.exception.js';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(private appLogger: AppLogger) {
    this.appLogger.setContext(LoggingInterceptor.name);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = request.method;
    const ctx = createRequestContext(request);
    const now = Date.now();

    return next.handle().pipe(
      tap(() => {
        const response = context.switchToHttp().getResponse();
        const resData = {
          method,
          statusCode: response.statusCode,
          responseTime: Date.now() - now,
          user: request.user?.id ?? 'anonymous',
        };
        this.appLogger.log(ctx, 'Request completed', { resData });
      }),
      catchError((e) => {
        const error =
          e instanceof BusinessException ? e : { message: e.message };
        this.appLogger.error(ctx, 'Request failed', {
          error,
          user: request.user?.id ?? 'anonymous',
        });
        // 오류는 다음 예외 처리 계층으로 그대로 넘김
        return throwError(() => e);
      }),
    );
  }
}
