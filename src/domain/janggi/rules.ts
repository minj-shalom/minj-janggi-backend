import {
  CHO,
  GAME_MOVE_LIMIT,
  HAN,
  MAX_MOVES,
} from './constants.js';
import { generateMoves } from './movegen.js';
import { isPass, type Position } from './position.js';

/** 한수쉼(패스)은 장군(자기 장이 공격받는 상태)이 아니면 언제든 할 수 있고, 연달아서도 할 수 있어요. */
export const canPass = (pos: Position): boolean => !pos.inCheck(pos.side);

/** 자기 장이 장군에 걸리지 않는 수만 (한수쉼 제외) */
export function realLegalMoves(pos: Position): number[] {
  const buffer = new Int32Array(MAX_MOVES);
  const count = generateMoves(pos, buffer, false);
  const side = pos.side;
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const m = buffer[i];
    pos.makeMove(m);
    const safe = !pos.isAttacked(pos.generals[side], side ^ 1);
    pos.unmakeMove(m);
    if (safe) result.push(m);
  }
  return result;
}

/** 같은 국면(둘 차례 포함)을 이 횟수째 만들게 되는 수는 둘 수 없어요 (3번째까지는 허용, 4번째부터 금지 - 아이폰 장기 앱과 같음) */
export const REPETITION_LIMIT = 4;

/**
 * 둘 수 있는 모든 합법 수. 한수쉼은 할 수 있을 때 맨 끝에 하나 들어가요.
 * 아래 두 가지 반복 수는 뺍니다. 다만 그러면 둘 수가 하나도 없을 때(한수쉼 포함)는 그대로 둬요.
 * - 같은 국면을 4번째로 만드는 수
 * - 왕복수: 한 기물이 두 칸을 왕복해서 같은 칸에 3번째로 들어가는 수 (Position.isThirdShuttle)
 */
export function legalMoves(pos: Position): number[] {
  const moves = realLegalMoves(pos);
  if (canPass(pos)) moves.push(pos.passMove());
  const allowed = moves.filter((m) => {
    if (pos.isThirdShuttle(m)) return false;
    pos.makeMove(m);
    const repeated = pos.repetitionCount() >= REPETITION_LIMIT;
    pos.unmakeMove(m);
    return !repeated;
  });
  return allowed.length > 0 ? allowed : moves;
}

function hasRealLegalMove(pos: Position): boolean {
  const buffer = new Int32Array(MAX_MOVES);
  const count = generateMoves(pos, buffer, false);
  const side = pos.side;
  for (let i = 0; i < count; i++) {
    const m = buffer[i];
    pos.makeMove(m);
    const safe = !pos.isAttacked(pos.generals[side], side ^ 1);
    pos.unmakeMove(m);
    if (safe) return true;
  }
  return false;
}

/**
 * 점수: 남은 기물의 점수 합 (차 13 · 포 7 · 마 5 · 상 3 · 사 3 · 졸 2, 장 0).
 * 처음에는 초 72점, 한 73.5점(덤 1.5)이고 기물을 잃을 때마다 깎여요. 100 배 한 값으로 돌려줘요.
 */
export interface ScoreResult {
  cho: number;
  han: number;
  /** 점수가 앞선 진영 (0 = 초, 1 = 한). 한의 덤 때문에 동점은 없음 */
  winner: number;
}

export function countScore(pos: Position): ScoreResult {
  const cho = pos.total(CHO);
  const han = pos.total(HAN);
  return { cho, han, winner: cho > han ? CHO : HAN };
}

/** 대국이 끝난 이유 (세부) */
export type EndDetail =
  'checkmate' | 'pass_behind' | 'low_score' | 'move_limit';
/** 저장되는 결과 사유: 외통 · 점수로 승부(계가) · 점수가 뒤진 채 한수쉼 (기권 · 시간패는 규칙으로 알 수 없어서 따로) */
export type EndReason = 'checkmate' | 'score' | 'pass';

export interface GameEnd {
  /** 이긴 진영 (0 = 초, 1 = 한). 무승부는 없음 */
  winner: number;
  reason: EndReason;
  detail: EndDetail;
}

/**
 * 이 국면에서 대국이 이미 끝났는지 (끝났으면 승자와 이유). 우선순위는 위에서부터:
 * 1. pass_behind: 점수가 뒤진 쪽이 한수쉼을 하면 그 쪽이 패배
 * 2. checkmate: 장군인데 피할 수 없음(외통) → 둘 차례인 쪽이 패배
 * 3. low_score: 기물을 잡아 어느 한 쪽이 10점 이하가 되면, 그 쪽이 한 수 더 두고 점수로 승부.
 *    그 수가 상대의 기물을 잡았다면 상대도 한 수 더 두고 점수로 승부 (Position.lowStage)
 * 4. move_limit: 200수에 도달하면 점수로 승부
 * 두 장이 마주 보는 빅장은 대국을 끝내지 않고 그대로 계속해요.
 * 무승부는 없고, 점수 승부는 한의 덤 1.5 때문에 동점이 없어요.
 */
export function gameEnd(pos: Position): GameEnd | null {
  const side = pos.side;
  const scoreWinner = (): number =>
    pos.total(CHO) > pos.total(HAN) ? CHO : HAN;

  if (pos.lastPassed && pos.total(side ^ 1) < pos.total(side)) {
    // 방금 쉰 쪽(side ^ 1)이 점수가 뒤져 있었으므로 둘 차례인 쪽이 이김
    return { winner: side, reason: 'pass', detail: 'pass_behind' };
  }
  if (pos.inCheck(side) && !hasRealLegalMove(pos)) {
    return { winner: side ^ 1, reason: 'checkmate', detail: 'checkmate' };
  }
  if (pos.lowStage === 3) {
    return { winner: scoreWinner(), reason: 'score', detail: 'low_score' };
  }
  if (pos.plyCount >= GAME_MOVE_LIMIT)
    return { winner: scoreWinner(), reason: 'score', detail: 'move_limit' };
  return null;
}

/** 한수쉼이 아닌 수만 (화면에 이동 힌트로 보여줄 때) */
export const withoutPass = (moves: number[]): number[] =>
  moves.filter((m) => !isPass(m));
