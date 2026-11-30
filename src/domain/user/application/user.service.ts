import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomBytes } from 'node:crypto';
import { AppUser } from '../domain/app-user.entity.js';
import { UserSetting } from '../domain/user-setting.entity.js';
import { UserTypeEnum } from '../../../common/status/UserTypeEnum.js';
import { BoardThemeEnum } from '../../../common/status/BoardThemeEnum.js';
import { PieceStyleEnum } from '../../../common/status/PieceStyleEnum.js';
import { hashGuestToken } from '../common/guard/guest-auth.guard.js';
import type { UpdateSettingsDto } from '../presentation/dto/request-dtos/user.request.dto.js';

export const toUserResponse = (user: AppUser) => ({
  id: user.id,
  type: user.type.toLowerCase(),
  nickname: user.nickname,
});

export const toSettingsResponse = (setting: UserSetting | null) => ({
  sound: setting?.sound ?? true,
  pieceStyle: (setting?.piece_style ?? PieceStyleEnum.HANJA).toLowerCase(),
  boardTheme: (setting?.board_theme ?? BoardThemeEnum.WOOD).toLowerCase(),
  moveHints: setting?.move_hints ?? true,
});

@Injectable()
export class UserService {
  constructor(private readonly em: EntityManager) {}

  /**
   * 비로그인 게스트를 만들고 토큰을 한 번만 알려줍니다.
   * 토큰은 DB 에 해시로만 저장하므로 잃어버리면 다시 만들어야 합니다. (프론트는 localStorage 에 보관)
   */
  async createGuest() {
    const token = randomBytes(32).toString('hex');
    const user = this.em.create(AppUser, {
      type: UserTypeEnum.GUEST,
      nickname: `게스트-${randomBytes(2).toString('hex')}`,
      guest_token_hash: hashGuestToken(token),
      last_seen_at: new Date(),
    });
    await this.em.flush();
    return { user: toUserResponse(user), token };
  }

  async getSettings(user: AppUser) {
    const setting = await this.em.findOne(UserSetting, {
      user: user.id,
      deleted_at: null,
    });
    return toSettingsResponse(setting);
  }

  /** 보낸 항목만 바꿉니다. (설정 행이 없으면 만듦) */
  async updateSettings(user: AppUser, dto: UpdateSettingsDto) {
    let setting = await this.em.findOne(UserSetting, {
      user: user.id,
      deleted_at: null,
    });
    if (!setting) {
      setting = this.em.create(UserSetting, { user, created_by: user.id });
    }
    if (dto.sound !== undefined) setting.sound = dto.sound;
    if (dto.pieceStyle !== undefined)
      setting.piece_style = dto.pieceStyle.toUpperCase() as PieceStyleEnum;
    if (dto.boardTheme !== undefined)
      setting.board_theme = dto.boardTheme.toUpperCase() as BoardThemeEnum;
    if (dto.moveHints !== undefined) setting.move_hints = dto.moveHints;
    setting.updated_by = user.id;
    await this.em.flush();
    return toSettingsResponse(setting);
  }
}
