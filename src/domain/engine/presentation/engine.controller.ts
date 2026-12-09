import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { EngineService } from '../application/engine.service.js';
import { GuestAuthGuard } from '../../user/common/guard/guest-auth.guard.js';
import {
  BestMoveDto,
  LegalMovesDto,
} from './dto/request-dtos/engine.request.dto.js';
import { RATE_LIMIT } from '../../../common/constants/rate-limit.js';

@ApiTags('Engine')
@Controller()
@UseGuards(GuestAuthGuard)
@ApiBearerAuth('Bearer')
export class EngineController {
  constructor(private readonly engineService: EngineService) {}

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 엔진의 다음 수 계산
   */
  @Post('engine/best-move')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: RATE_LIMIT.ENGINE })
  @ApiOperation({
    summary: '엔진의 다음 수 계산',
    description:
      '국면과 난이도를 주면 서버의 장기 엔진이 둘 차례인 쪽의 수를 계산해 돌려줍니다. 항상 장기 규칙대로 합법인 수이고, 난이도마다 생각하는 깊이와 시간이 다릅니다. ' +
      '입문 · 초급은 바로, 중급은 수 초 이내, 상급은 최대 약 10초까지 생각합니다. pass 가 true 이면 한수쉼입니다.',
  })
  @ApiOkResponse({ description: '다음 수를 계산했습니다.' })
  async bestMove(@Body() dto: BestMoveDto) {
    const data = await this.engineService.bestMove(
      dto.position.board,
      dto.position.turn,
      dto.level,
      dto.position.lastMovePassed,
      dto.position.moveCount,
      dto.position.history,
    );
    return { data, message: '다음 수를 계산했습니다.' };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 합법 수 조회
   */
  @Post('rules/legal-moves')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '합법 수 조회',
    description:
      '둘 차례인 쪽이 둘 수 있는 합법 수를 장기 규칙대로 계산합니다. 장군을 피하지 못하는 수는 제외되고, 한수쉼(pass)은 장군이 아니면 언제든 둘 수 있습니다(연속도 가능). ' +
      'scores 는 현재 점수(처음 초 72 · 한 73.5, 기물을 잃을 때마다 차감)입니다. ' +
      'end 가 null 이 아니면 대국이 끝난 국면이고 승자(winner)와 이유(reason: checkmate · score · pass)가 들어 있으며 moves 는 비어 있습니다. ' +
      '끝나는 경우는 외통, 점수가 뒤진 쪽이 한수쉼을 한 경우(pass_behind), 기물을 잡아 어느 한 쪽이 10점 이하가 된 뒤 한 번씩 더 둔 경우(low_score), 200수에 도달(move_limit)이고 점수 승부는 점수가 앞선 쪽이 이깁니다(무승부 없음). 두 장이 마주 보는 빅장은 대국을 끝내지 않습니다. ' +
      '직전 수가 한수쉼이었다면 lastMovePassed 를, 지금까지 둔 수를 moveCount 로 보내세요.',
  })
  @ApiOkResponse({ description: '합법 수를 조회했습니다.' })
  getLegalMoves(@Body() dto: LegalMovesDto) {
    const data = this.engineService.getLegalMoves(
      dto.board,
      dto.turn,
      dto.from,
      dto.lastMovePassed,
      dto.moveCount,
      dto.history,
    );
    return { data, message: '합법 수를 조회했습니다.' };
  }
}
