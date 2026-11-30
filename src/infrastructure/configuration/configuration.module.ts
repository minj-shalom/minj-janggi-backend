import '../../env.js';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { ThrottlerModule } from '@nestjs/throttler';
import MikroOrmConfig from './mikro-orm.config.js';
import { RATE_LIMIT } from '../../common/constants/rate-limit.js';
import { AppThrottlerGuard } from './app-throttler.guard.js';

@Module({
  imports: [
    MikroOrmModule.forRoot(MikroOrmConfig),
    // 요청 제한: 기본(분당) + 순간 폭주(초당) 두 가지를 모든 API 에 적용하고, 게스트 생성 · 엔진 같은 API 는 컨트롤러에서 더 엄격하게 지정
    ThrottlerModule.forRoot({
      // 테스트에서만 RATE_LIMIT_DISABLED=true 로 요청 제한을 끔 (운영 · 개발에서는 사용하지 않음)
      skipIf: () => process.env.RATE_LIMIT_DISABLED === 'true',
      throttlers: [
        { name: 'default', ...RATE_LIMIT.DEFAULT },
        { name: 'burst', ...RATE_LIMIT.BURST },
      ],
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class ConfigurationModule {}
