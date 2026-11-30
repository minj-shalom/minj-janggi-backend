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

/** 상차림 (마상상마 · 마상마상 · 상마마상 · 상마상마) */
@Unique({
  name: 'setup_code_unique',
  expression:
    'create unique index "setup_code_unique" on "setup" ("code") where deleted_at is null',
})
@Entity({ tableName: 'setup' })
export class Setup {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @Property({
    type: 'string',
    columnType: 'varchar(10)',
    nullable: false,
    comment: '상차림 코드 (M = 마, S = 상. 예: MSSM)',
  })
  code!: string;

  @Property({
    type: 'string',
    columnType: 'varchar(30)',
    nullable: false,
    comment: '표시 이름',
  })
  name!: string;

  @Property({
    type: 'json',
    columnType: 'jsonb',
    nullable: false,
    comment:
      '1 · 2 · 6 · 7번 줄에 놓이는 기물 (자기 기준 왼쪽부터, 예: ["HORSE", "ELEPHANT", "ELEPHANT", "HORSE"])',
  })
  pattern!: string[];

  @Property({
    type: 'integer',
    nullable: false,
    default: 0,
    comment: '정렬 순서',
  })
  sort_order!: number & Opt;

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
