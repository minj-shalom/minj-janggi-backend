import {
  CANNON,
  CHARIOT,
  CHO,
  ELEPHANT,
  FILES,
  GENERAL,
  GUARD,
  HAN,
  HORSE,
  KIND_NAMES,
  RANKS,
  SIDE_NAMES,
  SOLDIER,
  SQUARES,
  fileOf,
  kindOf,
  makePiece,
  rankOf,
  sideOf,
  squareOf,
  type KindName,
  type SideName,
} from './constants.js';
import { Position, encodeMove, moveFrom, moveTo } from './position.js';
import { legalMoves } from './rules.js';
import { palaceOf } from './tables.js';

/** API 의 JSON 형식 (프론트의 도메인 타입과 같은 모양) */
export interface PieceJson {
  side: SideName;
  kind: Exclude<KindName, ''>;
}
export type BoardJson = (PieceJson | null)[][];
export interface PointJson {
  file: number;
  rank: number;
}
export interface MoveJson {
  from: PointJson;
  to: PointJson;
}

export const sideToIndex = (side: SideName): number =>
  side === 'cho' ? CHO : HAN;
export const indexToSide = (side: number): SideName => SIDE_NAMES[side];

/** 10행 x 9열 JSON 보드를 보드 배열로 (모양은 미리 검증된 값이어야 해요) */
export function boardFromJson(board: BoardJson): Int8Array {
  const result = new Int8Array(SQUARES);
  for (let rank = 0; rank < RANKS; rank++) {
    for (let file = 0; file < FILES; file++) {
      const piece = board[rank][file];
      if (!piece) continue;
      result[squareOf(file, rank)] = makePiece(
        sideToIndex(piece.side),
        KIND_NAMES.indexOf(piece.kind),
      );
    }
  }
  return result;
}

export function boardToJson(board: ArrayLike<number>): BoardJson {
  return Array.from({ length: RANKS }, (_, rank) =>
    Array.from({ length: FILES }, (_, file): PieceJson | null => {
      const piece = board[squareOf(file, rank)];
      return piece === 0
        ? null
        : {
            side: indexToSide(sideOf(piece)),
            kind: KIND_NAMES[kindOf(piece)] as PieceJson['kind'],
          };
    }),
  );
}

export const positionFromJson = (
  board: BoardJson,
  turn: SideName,
  lastMovePassed = false,
  moveCount = 0,
): Position =>
  Position.fromBoard(
    boardFromJson(board),
    sideToIndex(turn),
    lastMovePassed,
    moveCount,
  );

/**
 * 처음 보드와 지금까지의 수순으로 국면을 만들어요 (반복 수 · 왕복수 제한에 쓰는 국면 기록이 함께 담김).
 * 수순이 현재 보드 · 차례와 맞지 않으면 기록 없이 보드만으로 만들어요.
 */
export function positionFromHistory(
  board: BoardJson,
  turn: SideName,
  initialBoard: BoardJson,
  moves: { from: PointJson; to: PointJson }[],
): Position | null {
  const pos = Position.fromBoard(boardFromJson(initialBoard), 0);
  for (const move of moves) {
    const from = squareOf(move.from.file, move.from.rank);
    const to = squareOf(move.to.file, move.to.rank);
    const piece = pos.board[from];
    if (piece === 0 || sideOf(piece) !== pos.side) return null;
    pos.makeMove(
      from === to
        ? pos.passMove()
        : encodeMove(from, to, pos.board[to], piece),
    );
  }
  const same =
    pos.side === sideToIndex(turn) &&
    JSON.stringify(boardToJson(pos.board)) ===
      JSON.stringify(boardToJson(boardFromJson(board)));
  return same ? pos : null;
}

export const pointToJson = (sq: number): PointJson => ({
  file: fileOf(sq),
  rank: rankOf(sq),
});
export const moveToJson = (m: number): MoveJson => ({
  from: pointToJson(moveFrom(m)),
  to: pointToJson(moveTo(m)),
});

/** JSON 수가 현재 국면에서 합법이면 수 값을, 아니면 null (한수쉼은 장의 칸에서 제자리) */
export function findLegalMove(pos: Position, move: MoveJson): number | null {
  const from = squareOf(move.from.file, move.from.rank);
  const to = squareOf(move.to.file, move.to.rank);
  for (const m of legalMoves(pos)) {
    if (moveFrom(m) === from && moveTo(m) === to) return m;
  }
  return null;
}

/** 기물 종류별 최대 개수 (시작 배치 기준) */
const MAX_COUNT = [0, 1, 2, 2, 2, 2, 2, 5];

/**
 * 국면이 장기 규칙상 있을 수 있는 모양인지 확인해서 문제가 있으면 이유를 돌려줘요.
 * - 양쪽 장이 하나씩, 자기 궁성 안에 있어야 함
 * - 기물 개수가 시작 배치를 넘으면 안 됨
 * - 방금 둔 쪽(둘 차례가 아닌 쪽)의 장이 장군 상태면 안 됨
 */
export function validatePosition(
  board: BoardJson,
  turn: SideName,
): string | null {
  const counts = [Array<number>(8).fill(0), Array<number>(8).fill(0)];
  const generals: number[] = [-1, -1];
  for (let rank = 0; rank < RANKS; rank++) {
    for (let file = 0; file < FILES; file++) {
      const piece = board[rank][file];
      if (!piece) continue;
      const side = sideToIndex(piece.side);
      const kind = KIND_NAMES.indexOf(piece.kind);
      counts[side][kind]++;
      if (kind === GENERAL) {
        generals[side] = squareOf(file, rank);
        if (palaceOf(file, rank) !== (side === CHO ? 0 : 1))
          return '장은 자기 궁성 안에 있어야 해요';
      }
      if (kind === GUARD && palaceOf(file, rank) !== (side === CHO ? 0 : 1))
        return '사는 자기 궁성 안에 있어야 해요';
    }
  }
  for (const side of [CHO, HAN]) {
    if (counts[side][GENERAL] !== 1) return '양쪽에 장이 하나씩 있어야 해요';
    for (const kind of [GUARD, ELEPHANT, HORSE, CHARIOT, CANNON, SOLDIER]) {
      if (counts[side][kind] > MAX_COUNT[kind])
        return '기물 개수가 올바르지 않아요';
    }
  }
  const pos = positionFromJson(board, turn);
  if (pos.inCheck(sideToIndex(turn) ^ 1))
    return '방금 둔 쪽의 장이 장군 상태일 수 없어요';
  return null;
}
