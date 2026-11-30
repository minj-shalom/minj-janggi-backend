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
import { BigIntType, Opt } from '@mikro-orm/core';
import { Game } from './game.entity.js';
import { PieceKindEnum } from '../../../common/status/PieceKindEnum.js';
import { SideEnum } from '../../../common/status/SideEnum.js';

/** 수순 (한 수가 한 행. 무르기는 소프트 딜리트로 처리) */
@Unique({
  name: 'game_move_game_no_unique',
  expression:
    'create unique index "game_move_game_no_unique" on "game_move" ("game_id", "move_no") where deleted_at is null',
})
@Index({
  name: 'game_move_game_idx',
  expression:
    'create index "game_move_game_idx" on "game_move" ("game_id", "move_no")',
})
@Entity({ tableName: 'game_move' })
export class GameMove {
  @PrimaryKey({ type: new BigIntType('string'), autoincrement: true })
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

  @Property({ type: 'integer', nullable: false, comment: '수 번호 (1부터)' })
  move_no!: number;

  @Enum({
    fieldName: 'side',
    nullable: false,
    comment: '둔 진영',
    items: () => SideEnum,
  })
  side!: SideEnum;

  @Enum({
    fieldName: 'piece',
    nullable: false,
    comment: '움직인 기물',
    items: () => PieceKindEnum,
  })
  piece!: PieceKindEnum;

  @Property({
    type: 'smallint',
    nullable: false,
    comment: '출발 줄 (0~8, 왼쪽→오른쪽)',
  })
  from_file!: number;

  @Property({
    type: 'smallint',
    nullable: false,
    comment: '출발 행 (0~9, 위→아래. 0 은 한의 뒷줄)',
  })
  from_rank!: number;

  @Property({ type: 'smallint', nullable: false, comment: '도착 줄 (0~8)' })
  to_file!: number;

  @Property({ type: 'smallint', nullable: false, comment: '도착 행 (0~9)' })
  to_rank!: number;

  @Enum({
    fieldName: 'captured_piece',
    nullable: true,
    comment: '잡은 기물 (상대 진영의 기물)',
    items: () => PieceKindEnum,
  })
  captured_piece?: PieceKindEnum;

  @Property({
    type: 'integer',
    nullable: true,
    comment: '이 수를 두는 데 걸린 시간(ms)',
  })
  spent_ms?: number;

  @Property({ type: 'uuid', nullable: true, comment: '삭제자' })
  deleted_by?: string;

  @Property({ type: 'datetime', nullable: false, comment: '생성 일시' })
  created_at: Date & Opt = new Date();

  @Property({ type: 'datetime', nullable: true, comment: '삭제 일시' })
  deleted_at?: Date;
}
