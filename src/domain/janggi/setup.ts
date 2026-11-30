import {
  CHARIOT,
  CANNON,
  ELEPHANT,
  FILES,
  GENERAL,
  GUARD,
  HORSE,
  RANKS,
  SOLDIER,
  SQUARES,
  makePiece,
} from './constants.js';

/** 상차림 4종: 자기 기준 왼쪽부터 1 · 2 · 6 · 7번 줄에 놓이는 기물 (M = 마, S = 상) */
export const SETUP_IDS = ['MSSM', 'MSMS', 'SMMS', 'SMSM'] as const;
export type SetupId = (typeof SETUP_IDS)[number];

const SETUP_PATTERNS: Record<
  SetupId,
  readonly [number, number, number, number]
> = {
  MSSM: [HORSE, ELEPHANT, ELEPHANT, HORSE],
  MSMS: [HORSE, ELEPHANT, HORSE, ELEPHANT],
  SMMS: [ELEPHANT, HORSE, HORSE, ELEPHANT],
  SMSM: [ELEPHANT, HORSE, ELEPHANT, HORSE],
};

export const setupPattern = (id: SetupId) => SETUP_PATTERNS[id];

/** 한 진영의 기물을 배치 (한은 180° 돌려서 같은 상차림이 자기 기준 왼쪽부터 놓이게 함) */
function placeSide(board: Int8Array, side: number, id: SetupId): void {
  const pattern = SETUP_PATTERNS[id];
  const flip = side === 1;
  const back = flip ? 0 : RANKS - 1;
  const dir = flip ? 1 : -1;
  const put = (file: number, rankOffset: number, kind: number) => {
    const f = flip ? FILES - 1 - file : file;
    board[(back + dir * rankOffset) * FILES + f] = makePiece(side, kind);
  };

  put(0, 0, CHARIOT);
  put(1, 0, pattern[0]);
  put(2, 0, pattern[1]);
  put(3, 0, GUARD);
  put(5, 0, GUARD);
  put(6, 0, pattern[2]);
  put(7, 0, pattern[3]);
  put(8, 0, CHARIOT);
  put(4, 1, GENERAL);
  put(1, 2, CANNON);
  put(7, 2, CANNON);
  for (const file of [0, 2, 4, 6, 8]) put(file, 3, SOLDIER);
}

/** 초기 배치 */
export function createInitialBoard(
  choSetup: SetupId,
  hanSetup: SetupId,
): Int8Array {
  const board = new Int8Array(SQUARES);
  placeSide(board, 0, choSetup);
  placeSide(board, 1, hanSetup);
  return board;
}
