import {
  INestApplication,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import expressBasicAuth from 'express-basic-auth';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { swaggerConfig } from './infrastructure/configuration/swagger.config.js';
import { VALIDATION_PIPE_OPTIONS } from './common/constants/common.js';
import { BusinessException } from './common/exceptions/exception/business.exception.js';
import { CommonExceptionCode } from './common/exceptions/error-codes/common.exception.codes.js';

/** class-validator 오류를 VALIDATION_ERROR 로 통일 */
function flattenValidationErrors(errors: ValidationError[]): string[] {
  return errors.flatMap((e) => [
    ...Object.values(e.constraints ?? {}).map((m) => m),
    ...flattenValidationErrors(e.children ?? []).map(
      (m) => `${e.property}.${m}`,
    ),
  ]);
}

/** 앱 공통 설정 (main.ts 와 e2e 테스트가 함께 사용) */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');

  // 앞단 프록시 한 단계만 신뢰 (X-Forwarded-For 를 조작해 요청 제한을 피하는 것 방지)
  (app as any).getHttpAdapter().getInstance().set('trust proxy', 1);

  const isProduction = process.env.NODE_ENV === 'production';
  const swaggerId = process.env.SWAGGER_ID;
  const swaggerPw = process.env.SWAGGER_PW;
  // 계정을 지정하면 문서 접속에 기본 인증을 걸고, 지정하지 않으면(로컬) 그대로 엽니다. production 에서는 문서를 열지 않음
  if (!isProduction && swaggerId && swaggerPw) {
    app.use(
      ['/docs'],
      expressBasicAuth({ challenge: true, users: { [swaggerId]: swaggerPw } }),
    );
  }

  const allowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    ...(process.env.ACCESS_ORIGIN_DOMAIN ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  ];

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      // origin 이 없거나(서버사이드 호출 등) 허용된 도메인이면 통과
      if (!origin || allowedOrigins.some((o) => origin.startsWith(o))) {
        callback(null, true);
      } else {
        // 에러를 던지기보다 false 를 주어 CORS 차단만 하고 프로세스는 살립니다.
        callback(null, false);
      }
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    optionsSuccessStatus: 200,
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
  });

  app.use(json({ limit: '2mb' }));
  app.use(urlencoded({ extended: true, limit: '2mb' }));

  app.useGlobalPipes(
    new ValidationPipe({
      ...VALIDATION_PIPE_OPTIONS,
      exceptionFactory: (errors) =>
        new BusinessException(
          CommonExceptionCode.VALIDATION_ERROR,
          flattenValidationErrors(errors).join(', '),
        ),
    }),
  );

  if (!isProduction) {
    const document = SwaggerModule.createDocument(app, swaggerConfig, {
      ignoreGlobalPrefix: false,
    });
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  app.use(helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));
}
