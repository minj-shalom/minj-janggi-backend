import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { GameService } from '../application/game.service.js';
import { GuestAuthGuard } from '../../user/common/guard/guest-auth.guard.js';
import {
  GameListQuery,
  SaveGameDto,
} from './dto/request-dtos/game.request.dto.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import type { AppUser } from '../../user/domain/app-user.entity.js';

@ApiTags('Games')
@Controller('games')
@UseGuards(GuestAuthGuard)
@ApiBearerAuth('Bearer')
export class GameController {
  constructor(private readonly gameService: GameService) {}

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 내 대국 목록 조회
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '내 대국 목록 조회',
    description: '최근에 둔 순서입니다. 각 대국은 수순을 모두 포함합니다.',
  })
  @ApiOkResponse({ description: '대국 목록을 조회했습니다.' })
  async list(@CurrentUser() user: AppUser, @Query() query: GameListQuery) {
    return {
      data: await this.gameService.list(user, query),
      message: '대국 목록을 조회했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 대국 한 판 조회
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '대국 한 판 조회',
    description: '내 대국이 아니거나 없으면 404 입니다.',
  })
  @ApiOkResponse({ description: '대국을 조회했습니다.' })
  async get(
    @CurrentUser() user: AppUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return {
      data: await this.gameService.get(user, id),
      message: '대국을 조회했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 대국 저장 (없으면 만들고, 있으면 갱신)
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '대국 저장',
    description:
      '대국 전체를 저장합니다. id 는 프론트가 만든 UUID 이고, 없으면 새로 만들고 있으면 바뀐 부분만 반영합니다(무르기로 줄어든 수도 반영). ' +
      '서버가 수순을 처음부터 장기 규칙대로 재생해서 합법이 아닌 수 · 맞지 않는 보드 · 맞지 않는 결과는 422 로 거부합니다. ' +
      '시작한 대국의 난이도 · 상차림 · 시간 규칙은 바꿀 수 없고, 끝난 대국은 바꿀 수 없습니다.',
  })
  @ApiOkResponse({ description: '대국을 저장했습니다.' })
  async save(
    @CurrentUser() user: AppUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveGameDto,
  ) {
    return {
      data: await this.gameService.save(user, id, dto),
      message: '대국을 저장했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 대국 삭제
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '대국 삭제',
    description: '행을 지우지 않고 삭제 일시만 기록합니다(소프트 딜리트).',
  })
  @ApiNoContentResponse({ description: '대국을 삭제했습니다.' })
  async remove(
    @CurrentUser() user: AppUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.gameService.remove(user, id);
    return { data: null, message: '대국을 삭제했습니다.' };
  }
}
