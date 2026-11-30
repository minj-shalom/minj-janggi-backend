/**
 * 장기 엔진 기본 상수 - 서버가 직접 구현한 순수 TypeScript (Nest · DB 와 무관).
 *
 * 보드: 9줄(file 0~8, 왼쪽→오른쪽) x 10행(rank 0~9, 위→아래).
 * rank 0 은 한의 뒷줄, rank 9 는 초의 뒷줄이고 초가 선공이에요.
 * 칸 번호(sq)는 rank * 9 + file (0~89).
 */
export const FILES = 9;
export const RANKS = 10;
export const SQUARES = FILES * RANKS;

/** 진영 */
export const CHO = 0;
export const HAN = 1;

/** 기물 종류 (0 은 빈 칸) */
export const EMPTY = 0;
export const GENERAL = 1;
export const GUARD = 2;
export const ELEPHANT = 3;
export const HORSE = 4;
export const CHARIOT = 5;
export const CANNON = 6;
export const SOLDIER = 7;

/** 기물 = 종류 | (진영 << 3). 한의 기물은 8 이상이에요. */
export const makePiece = (side: number, kind: number): number =>
  kind | (side << 3);
export const kindOf = (piece: number): number => piece & 7;
export const sideOf = (piece: number): number => piece >> 3;

export const squareOf = (file: number, rank: number): number =>
  rank * FILES + file;
export const fileOf = (sq: number): number => sq % FILES;
export const rankOf = (sq: number): number => (sq / FILES) | 0;

/** 종류 이름 (API 의 JSON 과 같은 이름) */
export const KIND_NAMES = [
  '',
  'general',
  'guard',
  'elephant',
  'horse',
  'chariot',
  'cannon',
  'soldier',
] as const;
export type KindName = (typeof KIND_NAMES)[number];
export const SIDE_NAMES = ['cho', 'han'] as const;
export type SideName = (typeof SIDE_NAMES)[number];

/** 기물 가치 (차 13 · 포 7 · 마 5 · 상 3 · 사 3 · 졸 2 점의 100배). 장은 항상 양쪽에 있으므로 0 */
export const KIND_VALUE = [0, 0, 300, 300, 500, 1300, 700, 200];
/** 잡히는 기물의 순서 매기기용 가치 (장은 잡히지 않지만 안전하게 크게) */
export const ORDER_VALUE = [0, 20000, 300, 300, 500, 1300, 700, 200];

/** 한 쪽이 둘 수 있는 수의 최대 개수 (넉넉히) */
export const MAX_MOVES = 256;

/** 한이 후공이라 받는 덤 (1.5점, 점수는 100 배 한 값으로 다룸) */
export const HAN_KOMI = 150;
/** 한 대국에서 둘 수 있는 최대 수(한수쉼 포함). 이 수에 도달하면 점수로 승부를 가름 */
export const GAME_MOVE_LIMIT = 200;
/** 어느 한 쪽의 점수가 이 값 이하가 되면 그 자리에서 끝내고 점수로 승부를 가름 (10점) */
export const LOW_SCORE_LIMIT = 1000;
