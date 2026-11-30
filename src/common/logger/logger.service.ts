import { Injectable, Scope } from '@nestjs/common';
import { createLogger, Logger, transports } from 'winston';
import winstonDaily from 'winston-daily-rotate-file';
import { RequestContext } from '../request-context/request-context.dto.js';

@Injectable({ scope: Scope.TRANSIENT })
export class AppLogger {
  private context?: string;
  private logger: Logger;

  public setContext(context: string): void {
    this.context = context;
  }

  constructor() {
    this.logger = createLogger({
      transports: [
        new transports.Console(),
        new winstonDaily({
          level: 'info',
          datePattern: 'YYYY-MM-DD',
          dirname: 'logs',
          filename: `%DATE%.log`,
          maxFiles: 30,
          zippedArchive: true,
        }),
        new winstonDaily({
          level: 'error',
          datePattern: 'YYYY-MM-DD',
          dirname: 'logs',
          filename: `%DATE%.error.log`,
          maxFiles: 30,
          zippedArchive: true,
        }),
      ],
    });
  }

  error(
    ctx: RequestContext,
    message: string,
    meta?: Record<string, any>,
  ): Logger {
    return this.logger.error({
      message,
      contextName: this.context,
      ctx,
      timestamp: new Date().toISOString(),
      ...meta,
    });
  }

  warn(
    ctx: RequestContext,
    message: string,
    meta?: Record<string, any>,
  ): Logger {
    return this.logger.warn({
      message,
      contextName: this.context,
      ctx,
      timestamp: new Date().toISOString(),
      ...meta,
    });
  }

  debug(
    ctx: RequestContext,
    message: string,
    meta?: Record<string, any>,
  ): Logger {
    return this.logger.debug({
      message,
      contextName: this.context,
      ctx,
      timestamp: new Date().toISOString(),
      ...meta,
    });
  }

  log(
    ctx: RequestContext,
    message: string,
    meta?: Record<string, any>,
  ): Logger {
    return this.logger.info({
      message,
      contextName: this.context,
      ctx,
      timestamp: new Date().toISOString(),
      ...meta,
    });
  }
}
