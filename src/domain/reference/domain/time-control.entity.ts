/**
 * 테이블 · 엔티티는 minj-janggi-migration 레포가 관리합니다. (이 앱은 스키마를 만들거나 바꾸지 않음)
 * 엔티티를 바꿀 때는 migration 레포의 엔티티와 함께 수정하세요.
 */
import {
  Entity,
  Enum,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Opt } from '@mikro-orm/core';
import { BasicStatusEnum } from '../../../common/status/BasicStatusEnum.js';

/** 시간 규칙 (본시간을 다 쓰면 초읽기 시간이 정해진 횟수만큼 주어짐) */
@Unique({
  name: 'time_control_code_unique',
  expression:
    'create unique index "time_control_code_unique" on "time_control" ("code") where deleted_at is null',
})
@Unique({
  name: 'time_control_default_unique',
  expression:
    'create unique index "time_control_default_unique" on "time_control" ("is_default") where is_default = true and "deleted_at" is null',
})
@Entity({ tableName: 'time_control' })
export class TimeControl {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @Property({
    type: 'string',
    columnType: 'varchar(50)',
    nullable: false,
    comment: '시간 규칙 코드',
  })
  code!: string;

  @Property({
    type: 'string',
    columnType: 'varchar(100)',
    nullable: false,
    comment: '표시 이름',
  })
  name!: string;

  @Property({ type: 'integer', nullable: false, comment: '한 쪽당 본시간(초)' })
  main_seconds!: number;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '초읽기 한 번당 시간(초)',
  })
  byoyomi_seconds!: number;

  @Property({
    type: 'integer',
    nullable: false,
    comment: '초읽기 횟수 (모두 쓰면 시간패)',
  })
  byoyomi_periods!: number;

  @Property({
    type: 'boolean',
    nullable: false,
    default: false,
    comment: '새 대국의 기본 시간 규칙 여부 (하나만 지정 가능)',
  })
  is_default!: boolean & Opt;

  @Enum({
    fieldName: 'status',
    nullable: false,
    comment: '상태',
    items: () => BasicStatusEnum,
    default: BasicStatusEnum.ACTIVE,
  })
  status!: BasicStatusEnum & Opt;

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
