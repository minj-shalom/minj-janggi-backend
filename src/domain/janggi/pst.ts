import {
  CANNON,
  CHARIOT,
  ELEPHANT,
  FILES,
  GENERAL,
  GUARD,
  HORSE,
  KIND_VALUE,
  RANKS,
  SOLDIER,
  SQUARES,
} from './constants.js';

/**
 * 기물 가치 + 위치 점수. PST[기물 * 90 + 칸] = 그 기물 주인에게 유리한 정도(양수).
 * 기물 = 종류 | (진영 << 3).
 */
export const PST = new Int16Array(16 * SQUARES);

function bonus(kind: number, file: number, adv: number): number {
  // adv: 자기 뒷줄에서 얼마나 전진했는지 (0 = 자기 뒷줄, 9 = 상대 뒷줄)
  const center = 4 - Math.abs(file - 4); // 0~4, 가운데 줄일수록 큼
  const inEnemyPalace = adv >= 7 && file >= 3 && file <= 5;
  switch (kind) {
    case SOLDIER:
      return (
        14 * Math.max(0, adv - 3) +
        (inEnemyPalace ? 35 : 0) +
        (file >= 2 && file <= 6 ? 6 : 0)
      );
    case HORSE:
      return 5 * center + (adv >= 3 && adv <= 7 ? 12 : 0);
    case ELEPHANT:
      return 3 * center + (adv >= 2 ? 6 : 0);
    case CHARIOT:
      return (
        (adv >= 5 ? 15 : 0) +
        (file >= 3 && file <= 5 ? 8 : 0) +
        (inEnemyPalace ? 10 : 0)
      );
    case CANNON:
      return (adv >= 2 && adv <= 7 ? 10 : 0) + (file === 4 ? 6 : 0);
    case GUARD:
      return adv <= 2 && file >= 3 && file <= 5 ? 10 : 0;
    case GENERAL:
      return file === 4 && adv === 1 ? 20 : adv >= 2 ? -10 : 0;
    default:
      return 0;
  }
}

for (let side = 0; side < 2; side++) {
  for (let kind = 1; kind <= 7; kind++) {
    for (let sq = 0; sq < SQUARES; sq++) {
      const file = sq % FILES;
      const rank = (sq / FILES) | 0;
      const adv = side === 0 ? RANKS - 1 - rank : rank;
      PST[(kind | (side << 3)) * SQUARES + sq] =
        KIND_VALUE[kind] + bonus(kind, file, adv);
    }
  }
}
