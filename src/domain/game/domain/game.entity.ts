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
} from '@mikro-orm/decorators/legacy';
import { Opt } from '@mikro-orm/core';
import { Level } from '../../reference/domain/level.entity.js';
import { TimeControl } from '../../reference/domain/time-control.entity.js';
import { GameStatusEnum } from '../../../common/status/GameStatusEnum.js';
import { ResultReasonEnum } from '../../../common/status/ResultReasonEnum.js';
import { SideEnum } from '../../../common/status/SideEnum.js';

/** 대국 (진영별 대국자는 game_player, 수순은 game_move) */
@Index({
  name: 'game_status_updated_idx',
  expression:
    'create index "game_status_updated_idx" on "game" ("status", "updated_at")',
})
@Entity({ tableName: 'game' })
export class Game {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @ManyToOne({
    fieldName: 'level_id',
    columnType: 'uuid',
    nullable: false,
    deleteRule: 'restrict',
    comment: '난이도',
    entity: () => Level,
  })
  level!: Level;

  @ManyToOne({
    fieldName: 'time_control_id',
    columnType: 'uuid',
    nullable: false,
    deleteRule: 'restrict',
    comment: '시간 규칙',
    entity: () => TimeControl,
  })
  time_control!: TimeControl;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '한 쪽당 본시간(초) - 대국 시작 시점 값',
  })
  main_seconds!: number;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '초읽기 한 번당 시간(초) - 대국 시작 시점 값',
  })
  byoyomi_seconds!: number;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '초읽기 횟수 - 대국 시작 시점 값',
  })
  byoyomi_periods!: number;

  @Enum({
    fieldName: 'status',
    nullable: false,
    comment: '대국 상태',
    items: () => GameStatusEnum,
    default: GameStatusEnum.PLAYING,
  })
  status!: GameStatusEnum & Opt;

  @Enum({
    fieldName: 'turn',
    nullable: false,
    comment: '지금 둘 차례',
    items: () => SideEnum,
    default: SideEnum.CHO,
  })
  turn!: SideEnum & Opt;

  @Property({
    type: 'json',
    columnType: 'jsonb',
    nullable: false,
    comment: '첫 수를 두기 전의 보드 (복기용)',
  })
  initial_board!: object;

  @Property({
    type: 'json',
    columnType: 'jsonb',
    nullable: false,
    comment: '현재 보드 (이어두기용)',
  })
  board!: object;

  @Enum({
    fieldName: 'winner',
    nullable: true,
    comment: '승리한 진영 (진행 중이면 비어 있음)',
    items: () => SideEnum,
  })
  winner?: SideEnum;

  @Enum({
    fieldName: 'result_reason',
    nullable: true,
    comment: '종료 사유',
    items: () => ResultReasonEnum,
  })
  result_reason?: ResultReasonEnum;

  @Property({ type: 'datetime', nullable: false, comment: '시작 일시' })
  started_at: Date & Opt = new Date();

  @Property({ type: 'datetime', nullable: true, comment: '종료 일시' })
  finished_at?: Date;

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
