/**
 * 테이블 · 엔티티는 minj-janggi-migration 레포가 관리합니다. (이 앱은 스키마를 만들거나 바꾸지 않음)
 * 엔티티를 바꿀 때는 migration 레포의 엔티티와 함께 수정하세요.
 */
import {
  Entity,
  Enum,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Opt } from '@mikro-orm/core';
import { AppUser } from './app-user.entity.js';
import { BoardThemeEnum } from '../../../common/status/BoardThemeEnum.js';
import { PieceStyleEnum } from '../../../common/status/PieceStyleEnum.js';

/** 사용자 화면 설정 (사용자 1명당 1행) */
@Unique({
  name: 'user_setting_user_unique',
  expression:
    'create unique index "user_setting_user_unique" on "user_setting" ("user_id") where deleted_at is null',
})
@Entity({ tableName: 'user_setting' })
export class UserSetting {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @ManyToOne({
    fieldName: 'user_id',
    columnType: 'uuid',
    nullable: false,
    deleteRule: 'restrict',
    comment: '사용자 고유 식별자',
    entity: () => AppUser,
  })
  user!: AppUser;

  @Property({
    type: 'boolean',
    nullable: false,
    default: true,
    comment: '소리',
  })
  sound!: boolean & Opt;

  @Enum({
    fieldName: 'piece_style',
    nullable: false,
    comment: '기물 표기',
    items: () => PieceStyleEnum,
    default: PieceStyleEnum.HANJA,
  })
  piece_style!: PieceStyleEnum & Opt;

  @Enum({
    fieldName: 'board_theme',
    nullable: false,
    comment: '보드 테마',
    items: () => BoardThemeEnum,
    default: BoardThemeEnum.WOOD,
  })
  board_theme!: BoardThemeEnum & Opt;

  @Property({
    type: 'boolean',
    nullable: false,
    default: true,
    comment: '이동 힌트',
  })
  move_hints!: boolean & Opt;

  @Property({ type: 'uuid', nullable: true, comment: '생성자' })
  created_by?: string;

  @Property({ type: 'uuid', nullable: true, comment: '수정자' })
  updated_by?: string;

  @Property({ type: 'uuid', nullable: true, comment: '삭제자' })
  deleted_by?: string;

  @Property({ type: 'datetime', nullable: false, comment: '생성 일시' })
  created_at: Date & Opt = new Date();

  @Property({
    type: 'datetime',
    nullable: false,
    comment: '수정 일시',
    onUpdate: () => new Date(),
  })
  updated_at: Date & Opt = new Date();

  @Property({ type: 'datetime', nullable: true, comment: '삭제 일시' })
  deleted_at?: Date;
}
