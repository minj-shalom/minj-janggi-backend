import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReferenceService } from '../application/reference.service.js';

/** 대국 설정 화면에서 보여주는 기준 데이터 (로그인 없이 조회) */
@ApiTags('Reference')
@Controller()
export class ReferenceController {
  constructor(private readonly referenceService: ReferenceService) {}

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 난이도 목록 조회
   */
  @Get('levels')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '난이도 목록 조회',
    description:
      '입문 · 초급 · 중급 · 상급 · 최상 (id 는 beginner · novice · intermediate · advanced · master).',
  })
  @ApiOkResponse({ description: '난이도 목록을 조회했습니다.' })
  async getLevels() {
    return {
      data: await this.referenceService.getLevels(),
      message: '난이도 목록을 조회했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 상차림 목록 조회
   */
  @Get('setups')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '상차림 목록 조회',
    description:
      '마상상마 · 마상마상 · 상마마상 · 상마상마. pattern 은 자기 기준 왼쪽부터 1 · 2 · 6 · 7번 줄의 기물입니다.',
  })
  @ApiOkResponse({ description: '상차림 목록을 조회했습니다.' })
  async getSetups() {
    return {
      data: await this.referenceService.getSetups(),
      message: '상차림 목록을 조회했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 시간 규칙 목록 조회
   */
  @Get('time-controls')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '시간 규칙 목록 조회',
    description:
      '본시간을 다 쓰면 초읽기가 시작됩니다. isDefault 가 새 대국의 기본 규칙입니다.',
  })
  @ApiOkResponse({ description: '시간 규칙 목록을 조회했습니다.' })
  async getTimeControls() {
    return {
      data: await this.referenceService.getTimeControls(),
      message: '시간 규칙 목록을 조회했습니다.',
    };
  }
}
