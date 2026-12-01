import { FILES, RANKS, SQUARES, squareOf } from './constants.js';

/** 상하좌우 (dx, dy) */
const ORTH: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];
/** 궁성 안의 대각선 방향 */
const DIAG: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const inside = (file: number, rank: number): boolean =>
  file >= 0 && file < FILES && rank >= 0 && rank < RANKS;

/** 궁성 번호: 0 = 초(rank 7~9), 1 = 한(rank 0~2), -1 = 궁성 밖 */
export function palaceOf(file: number, rank: number): number {
  if (file < 3 || file > 5) return -1;
  if (rank >= 7) return 0;
  if (rank <= 2) return 1;
  return -1;
}

/** 궁성 안의 대각선이 지나는 점(네 모서리와 중앙)인지 */
function isDiagNode(file: number, rank: number): boolean {
  const palace = palaceOf(file, rank);
  if (palace < 0) return false;
  const base = palace === 0 ? 7 : 0;
  return (file - 3 + (rank - base)) % 2 === 0;
}

const bytes = (list: number[]): Uint8Array => Uint8Array.from(list);

/** 차 · 포가 움직이는 줄(상하좌우, 궁성 점에서는 대각선도). 각 줄은 가까운 칸부터 순서대로 */
export const RAYS: Uint8Array[][] = [];
/** 장 · 사가 한 칸 움직일 수 있는 칸 (궁성 안, 궁성 선을 따라) */
export const PALACE_STEPS: Uint8Array[] = [];
/** 마: [다리 칸, 도착 칸] 쌍을 이어 붙인 배열 */
export const HORSE_MOVES: Uint8Array[] = [];
/** 상: [첫 다리, 둘째 다리, 도착] 셋을 이어 붙인 배열 */
export const ELEPHANT_MOVES: Uint8Array[] = [];
/** 졸 · 병이 갈 수 있는 칸 (진영별) */
export const SOLDIER_STEPS: Uint8Array[][] = [[], []];

/** 거꾸로 찾기용: 칸 t 를 공격할 수 있는 마 [마 위치, 다리] / 상 [위치, 다리1, 다리2] / 졸 [위치] */
export const HORSE_ATTACKERS: number[][] = Array.from(
  { length: SQUARES },
  () => [],
);
export const ELEPHANT_ATTACKERS: number[][] = Array.from(
  { length: SQUARES },
  () => [],
);
export const SOLDIER_ATTACKERS: number[][][] = [
  Array.from({ length: SQUARES }, () => []),
  Array.from({ length: SQUARES }, () => []),
];

for (let sq = 0; sq < SQUARES; sq++) {
  const file = sq % FILES;
  const rank = (sq / FILES) | 0;
  const palace = palaceOf(file, rank);

  // 차 · 포 줄
  const rays: Uint8Array[] = [];
  for (const [dx, dy] of ORTH) {
    const ray: number[] = [];
    for (let f = file + dx, r = rank + dy; inside(f, r); f += dx, r += dy)
      ray.push(squareOf(f, r));
    if (ray.length > 0) rays.push(bytes(ray));
  }
  if (isDiagNode(file, rank)) {
    for (const [dx, dy] of DIAG) {
      const ray: number[] = [];
      for (
        let f = file + dx, r = rank + dy;
        inside(f, r) && palaceOf(f, r) === palace;
        f += dx, r += dy
      ) {
        ray.push(squareOf(f, r));
      }
      if (ray.length > 0) rays.push(bytes(ray));
    }
  }
  RAYS.push(rays);

  // 장 · 사 한 칸
  const steps: number[] = [];
  if (palace >= 0) {
    for (const [dx, dy] of ORTH) {
      const f = file + dx;
      const r = rank + dy;
      if (inside(f, r) && palaceOf(f, r) === palace) steps.push(squareOf(f, r));
    }
    if (isDiagNode(file, rank)) {
      for (const [dx, dy] of DIAG) {
        const f = file + dx;
        const r = rank + dy;
        if (inside(f, r) && palaceOf(f, r) === palace)
          steps.push(squareOf(f, r));
      }
    }
  }
  PALACE_STEPS.push(bytes(steps));

  // 마: 한 칸 직진(다리) 뒤 바깥쪽 대각선 한 칸
  const horse: number[] = [];
  for (const [dx, dy] of ORTH) {
    const legF = file + dx;
    const legR = rank + dy;
    if (!inside(legF, legR)) continue;
    const perps =
      dx === 0
        ? ([
            [1, 0],
            [-1, 0],
          ] as const)
        : ([
            [0, 1],
            [0, -1],
          ] as const);
    for (const [px, py] of perps) {
      const f = legF + dx + px;
      const r = legR + dy + py;
      if (!inside(f, r)) continue;
      horse.push(squareOf(legF, legR), squareOf(f, r));
      HORSE_ATTACKERS[squareOf(f, r)].push(sq, squareOf(legF, legR));
    }
  }
  HORSE_MOVES.push(bytes(horse));

  // 상: 한 칸 직진 뒤 바깥쪽 대각선 두 칸 (지나는 두 칸이 모두 비어 있어야 함)
  const elephant: number[] = [];
  for (const [dx, dy] of ORTH) {
    const leg1F = file + dx;
    const leg1R = rank + dy;
    if (!inside(leg1F, leg1R)) continue;
    const perps =
      dx === 0
        ? ([
            [1, 0],
            [-1, 0],
          ] as const)
        : ([
            [0, 1],
            [0, -1],
          ] as const);
    for (const [px, py] of perps) {
      const sx = dx + px;
      const sy = dy + py;
      const leg2F = leg1F + sx;
      const leg2R = leg1R + sy;
      const f = leg2F + sx;
      const r = leg2R + sy;
      if (!inside(leg2F, leg2R) || !inside(f, r)) continue;
      elephant.push(
        squareOf(leg1F, leg1R),
        squareOf(leg2F, leg2R),
        squareOf(f, r),
      );
      ELEPHANT_ATTACKERS[squareOf(f, r)].push(
        sq,
        squareOf(leg1F, leg1R),
        squareOf(leg2F, leg2R),
      );
    }
  }
  ELEPHANT_MOVES.push(bytes(elephant));

  // 졸 · 병: 앞(초는 위, 한은 아래), 좌우. 적 궁성 안의 대각선 점에서는 앞쪽 대각선도
  for (let side = 0; side < 2; side++) {
    const forward = side === 0 ? -1 : 1;
    const enemyPalace = side === 0 ? 1 : 0;
    const targets: number[] = [];
    for (const [dx, dy] of [
      [0, forward],
      [-1, 0],
      [1, 0],
    ] as const) {
      const f = file + dx;
      const r = rank + dy;
      if (inside(f, r)) targets.push(squareOf(f, r));
    }
    if (palace === enemyPalace && isDiagNode(file, rank)) {
      for (const dx of [-1, 1]) {
        const f = file + dx;
        const r = rank + forward;
        if (inside(f, r) && palaceOf(f, r) === enemyPalace)
          targets.push(squareOf(f, r));
      }
    }
    SOLDIER_STEPS[side].push(bytes(targets));
    for (const t of targets) SOLDIER_ATTACKERS[side][t].push(sq);
  }
}

/**
 * KING_DANGER[장 칸 * 90 + 칸] = 1 이면, 그 칸에 있던 기물이 움직일 때 장이 공격에 노출될 수 있음.
 * isAttacked 가 보는 공격(차 · 포의 줄, 마 · 상의 다리)에 쓰이는 칸만 표시해서,
 * 그 밖의 기물이 움직일 때는 장 안전 검사를 건너뛰어도 결과가 같게 함.
 */
export const KING_DANGER = new Uint8Array(SQUARES * SQUARES);
for (let king = 0; king < SQUARES; king++) {
  for (const ray of RAYS[king]) for (const sq of ray) KING_DANGER[king * SQUARES + sq] = 1;
  const horses = HORSE_ATTACKERS[king];
  for (let i = 0; i < horses.length; i += 2) KING_DANGER[king * SQUARES + horses[i + 1]] = 1;
  const elephants = ELEPHANT_ATTACKERS[king];
  for (let i = 0; i < elephants.length; i += 3) {
    KING_DANGER[king * SQUARES + elephants[i + 1]] = 1;
    KING_DANGER[king * SQUARES + elephants[i + 2]] = 1;
  }
}
