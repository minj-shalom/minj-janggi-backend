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
import { UserTypeEnum } from '../../../common/status/UserTypeEnum.js';

/** 사용자 (비로그인 게스트와 로그인 회원. 게스트가 로그인하면 같은 행을 MEMBER 로 전환) */
@Unique({
  name: 'app_user_email_unique',
  expression:
    'create unique index "app_user_email_unique" on "app_user" ("email") where "deleted_at" is null and "email" is not null',
})
@Unique({
  name: 'app_user_guest_token_unique',
  expression:
    'create unique index "app_user_guest_token_unique" on "app_user" ("guest_token_hash") where "deleted_at" is null and "guest_token_hash" is not null',
})
@Entity({ tableName: 'app_user' })
export class AppUser {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string;

  @Enum({
    fieldName: 'type',
    nullable: false,
    comment: '사용자 유형',
    items: () => UserTypeEnum,
    default: UserTypeEnum.GUEST,
  })
  type!: UserTypeEnum & Opt;

  @Property({
    type: 'string',
    columnType: 'varchar(255)',
    nullable: true,
    comment: '이메일(회원 로그인 아이디, 소문자 정규화)',
  })
  email?: string;

  @Property({
    type: 'string',
    columnType: 'varchar(255)',
    nullable: true,
    comment: '비밀번호(해시, 회원만)',
  })
  password?: string;

  @Property({
    type: 'string',
    columnType: 'varchar(50)',
    nullable: false,
    comment: '닉네임',
  })
  nickname!: string;

  @Property({
    type: 'string',
    columnType: 'varchar(255)',
    nullable: true,
    comment: '게스트 기기 토큰 해시 (게스트 구분용)',
  })
  guest_token_hash?: string;

  @Property({ type: 'datetime', nullable: true, comment: '마지막 활동 일시' })
  last_seen_at?: Date;

  @Property({ type: 'datetime', nullable: true, comment: '마지막 로그인 일시' })
  last_login_at?: Date;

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
