import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Level } from '../domain/level.entity.js';
import { Setup } from '../domain/setup.entity.js';
import { TimeControl } from '../domain/time-control.entity.js';
import { BasicStatusEnum } from '../../../common/status/BasicStatusEnum.js';

/** 기준 데이터 (난이도 · 상차림 · 시간 규칙) 조회. 사용 중(ACTIVE)이고 삭제되지 않은 것만. */
@Injectable()
export class ReferenceService {
  constructor(private readonly em: EntityManager) {}

  async getLevels() {
    const levels = await this.em.find(
      Level,
      { deleted_at: null, status: BasicStatusEnum.ACTIVE },
      { orderBy: { sort_order: 'asc' } },
    );
    return levels.map((l) => ({
      id: l.code.toLowerCase(),
      code: l.code,
      name: l.name,
      description: l.description ?? null,
      sortOrder: l.sort_order,
    }));
  }

  async getSetups() {
    const setups = await this.em.find(
      Setup,
      { deleted_at: null, status: BasicStatusEnum.ACTIVE },
      { orderBy: { sort_order: 'asc' } },
    );
    return setups.map((s) => ({
      id: s.code,
      name: s.name,
      pattern: s.pattern.map((kind) => kind.toLowerCase()),
      sortOrder: s.sort_order,
    }));
  }

  async getTimeControls() {
    const list = await this.em.find(
      TimeControl,
      { deleted_at: null, status: BasicStatusEnum.ACTIVE },
      { orderBy: { code: 'asc' } },
    );
    return list.map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      mainSeconds: t.main_seconds,
      byoyomiSeconds: t.byoyomi_seconds,
      byoyomiPeriods: t.byoyomi_periods,
      isDefault: t.is_default,
    }));
  }
}
