import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('Health')
@SkipThrottle({ default: true, burst: true })
@Controller('health')
export class HealthController {
  constructor(private readonly em: EntityManager) {}

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 헬스 체크 (DB 연결까지 확인)
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '헬스 체크',
    description:
      '서비스와 DB 연결 상태, 프로덕트 버전(APP_VERSION)을 알려줍니다. DB 에 연결할 수 없으면 503 을 응답합니다.',
  })
  @ApiOkResponse({ description: '서비스가 정상 동작 중입니다.' })
  async checkServiceHealth() {
    try {
      await this.em.getConnection().execute('select 1');
    } catch {
      throw new ServiceUnavailableException(
        '데이터베이스에 연결할 수 없습니다.',
      );
    }
    return {
      data: {
        status: 'ok',
        db: 'up',
        // 프로덕트 버전 - 배포 시 APP_VERSION 환경변수(Git 태그, 예: v1.2.0)로 지정, 없으면 'dev'
        version: process.env.APP_VERSION || 'dev',
      },
      message: '서비스가 정상 동작 중입니다.',
    };
  }
}
