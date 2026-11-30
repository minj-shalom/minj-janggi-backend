import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserService, toUserResponse } from '../application/user.service.js';
import { GuestAuthGuard } from '../common/guard/guest-auth.guard.js';
import { UpdateSettingsDto } from './dto/request-dtos/user.request.dto.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { RATE_LIMIT } from '../../../common/constants/rate-limit.js';
import type { AppUser } from '../domain/app-user.entity.js';

@ApiTags('Users')
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 게스트 만들기
   */
  @Post('guest')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: RATE_LIMIT.GUEST_CREATE })
  @ApiOperation({
    summary: '게스트 만들기',
    description:
      '로그인 없이 쓰는 게스트를 만들고 토큰을 돌려줍니다. 토큰은 이때 한 번만 알려주므로 프론트가 보관하고, 이후 모든 요청에 `Authorization: Bearer <토큰>` 으로 보냅니다.',
  })
  @ApiCreatedResponse({ description: '게스트를 만들었습니다.' })
  async createGuest() {
    return {
      data: await this.userService.createGuest(),
      message: '게스트를 만들었습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 내 정보 조회
   */
  @Get('me')
  @UseGuards(GuestAuthGuard)
  @ApiBearerAuth('Bearer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '내 정보 조회' })
  @ApiOkResponse({ description: '내 정보를 조회했습니다.' })
  getMe(@CurrentUser() user: AppUser) {
    return { data: toUserResponse(user), message: '내 정보를 조회했습니다.' };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 내 화면 설정 조회
   */
  @Get('me/settings')
  @UseGuards(GuestAuthGuard)
  @ApiBearerAuth('Bearer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '내 화면 설정 조회',
    description: '저장된 설정이 없으면 기본값을 돌려줍니다.',
  })
  @ApiOkResponse({ description: '설정을 조회했습니다.' })
  async getSettings(@CurrentUser() user: AppUser) {
    return {
      data: await this.userService.getSettings(user),
      message: '설정을 조회했습니다.',
    };
  }

  /**
   * @version v1.0
   * @date 2026-11-30
   * @author 이민재
   * @description 내 화면 설정 수정
   */
  @Patch('me/settings')
  @UseGuards(GuestAuthGuard)
  @ApiBearerAuth('Bearer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '내 화면 설정 수정',
    description: '보낸 항목만 바꿉니다.',
  })
  @ApiOkResponse({ description: '설정을 수정했습니다.' })
  async updateSettings(
    @CurrentUser() user: AppUser,
    @Body() dto: UpdateSettingsDto,
  ) {
    return {
      data: await this.userService.updateSettings(user, dto),
      message: '설정을 수정했습니다.',
    };
  }
}
