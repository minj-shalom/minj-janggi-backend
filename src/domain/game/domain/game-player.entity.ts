/**
 * 테이블 · 엔티티는 minj-janggi-migration 레포가 관리합니다. (이 앱은 스키마를 만들거나 바꾸지 않음)
 * 엔티티를 바꿀 때는 migration 레포의 엔티티와 함께 수정하세요.
 */
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Opt } from '@mikro-orm/core';
import { AppUser } from '../../user/domain/app-user.entity.js';
import { Game } from './game.entity.js';
import { Setup } from '../../reference/domain/setup.entity.js';
import { PlayerTypeEnum } from '../../../common/status/PlayerTypeEnum.js';
import { SideEnum } from '../../../common/status/SideEnum.js';

/** 대국자 (대국 1판당 초 · 한 2행. 사람이면 user, 엔진이면 user 없음) 와 진영별 시계 */
@Unique({
  name: 'game_player_game_side_unique',
  expression:
    'create unique index "game_player_game_side_unique" on "game_player" ("game_id", "side") where deleted_at is null',
})
@Index({
  name: 'game_player_user_idx',
  expression:
    'create index "game_player_user_idx" on "game_player" ("user_id", "game_id")',
})
@Entity({ tableName: 'game_player' })
export class GamePlayer {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @ManyToOne({
    fieldName: 'game_id',
    columnType: 'uuid',
    nullable: false,
    deleteRule: 'restrict',
    comment: '대국 고유 식별자',
    entity: () => Game,
  })
  game!: Game;

  @Enum({
    fieldName: 'side',
    nullable: false,
    comment: '진영',
    items: () => SideEnum,
  })
  side!: SideEnum;

  @Enum({
    fieldName: 'type',
    nullable: false,
    comment: '대국자 유형',
    items: () => PlayerTypeEnum,
  })
  type!: PlayerTypeEnum;

  @ManyToOne({
    fieldName: 'user_id',
    columnType: 'uuid',
    nullable: true,
    deleteRule: 'restrict',
    comment: '사용자 (사람 대국자만)',
    entity: () => AppUser,
  })
  user?: AppUser;

  @Property({
    type: 'string',
    columnType: 'varchar(50)',
    nullable: false,
    comment: '표시 이름 (대국 당시 기준)',
  })
  name!: string;

  @ManyToOne({
    fieldName: 'setup_id',
    columnType: 'uuid',
    nullable: false,
    deleteRule: 'restrict',
    comment: '상차림',
    entity: () => Setup,
  })
  setup!: Setup;

  @Property({ type: 'integer', nullable: false, comment: '남은 본시간(ms)' })
  main_ms!: number;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '지금 초읽기 한 번에서 남은 시간(ms)',
  })
  period_ms!: number;

  @Property({ type: 'integer', nullable: false, comment: '남은 초읽기 횟수' })
  periods_left!: number;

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
