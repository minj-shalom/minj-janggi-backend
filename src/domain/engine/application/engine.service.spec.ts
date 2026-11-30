import { describe, expect, it } from 'vitest';
import { BusinessException } from '../../../common/exceptions/exception/business.exception.js';
import { EngineService } from './engine.service.js';
import {
  boardToJson,
  createInitialBoard,
  type BoardJson,
} from '../../janggi/index.js';

/** getLegalMoves 는 DB 를 쓰지 않으므로 의존성 없이 만들 수 있다 */
const service = new EngineService(null as any, null as any);

function board(pieces: [string, string, number, number][]): BoardJson {
  const rows: BoardJson = Array.from({ length: 10 }, () =>
    Array.from({ length: 9 }, () => null),
  );
  for (const [side, kind, file, rank] of pieces)
    rows[rank][file] = { side, kind } as any;
  return rows;
}

/** 양쪽이 10점을 넘게 해 주는 기물 (초 13점, 한 10점+덤) */
const padding = (): [string, string, number, number][] => [
  ...[0, 1, 2, 6, 7].map((f): [string, string, number, number] => [
    'cho',
    'soldier',
    f,
    6,
  ]),
  ['cho', 'elephant', 8, 6],
  ...[0, 1, 2, 6, 7].map((f): [string, string, number, number] => [
    'han',
    'soldier',
    f,
    3,
  ]),
];

describe('합법 수 API 로직', () => {
  const initial = boardToJson(createInitialBoard('MSSM', 'SMSM'));

  it('처음에는 초 72점 · 한 73.5점이고, 한수쉼은 장군이 아니면 후보에 들어 있다', () => {
    const data = service.getLegalMoves(initial, 'cho');
    expect(data.end).toBeNull();
    expect(data.scores).toEqual({ cho: 72, han: 73.5 });
    expect(data.moveCount).toBe(0);
    expect(data.moves.filter((m) => m.pass)).toHaveLength(1);
    expect(data.moves.length).toBeGreaterThan(20);
  });

  it('점수가 뒤진 쪽이 방금 쉬었다면 대국이 끝난 것이다 (둘 차례인 쪽의 승리)', () => {
    // 직전에 뒤진 초(72)가 쉬었다 → 한이 둘 차례: 한의 승리
    const data = service.getLegalMoves(initial, 'han', undefined, true);
    expect(data.end).toEqual({
      winner: 'han',
      reason: 'pass',
      detail: 'pass_behind',
    });
    expect(data.moves).toEqual([]);
    // 앞선 한(73.5)이 방금 쉬었다면 문제없이 계속
    const ahead = service.getLegalMoves(initial, 'cho', undefined, true);
    expect(ahead.end).toBeNull();
    // 한수쉼은 연달아서도 할 수 있음
    expect(ahead.moves.some((m) => m.pass)).toBe(true);
  });

  it('200수에 도달하면 점수로 승부가 난다 (무승부 없음)', () => {
    const before = service.getLegalMoves(initial, 'cho', undefined, false, 199);
    expect(before.end).toBeNull();
    const data = service.getLegalMoves(initial, 'cho', undefined, false, 200);
    expect(data.end).toEqual({
      winner: 'han',
      reason: 'score',
      detail: 'move_limit',
    });
    expect(data.moves).toEqual([]);
  });

  it('두 장이 마주 봐도(빅장) 대국은 끝나지 않고 합법 수가 있다', () => {
    const data = service.getLegalMoves(
      board([
        ['cho', 'general', 4, 8],
        ['han', 'general', 4, 1],
        ['cho', 'chariot', 0, 5],
        ...padding(),
      ]),
      'han',
    );
    expect(data.end).toBeNull();
    expect(data.scores).toEqual({ cho: 26, han: 11.5 });
    expect(data.moves.length).toBeGreaterThan(1);
  });

  it('어느 한 쪽이 10점 이하가 되면 그 자리에서 끝난다', () => {
    // 한은 장만 남아 1.5점 → 10점 이하, 점수가 앞선 초의 승리
    const data = service.getLegalMoves(
      board([
        ['cho', 'general', 3, 9],
        ['cho', 'chariot', 0, 5],
        ['han', 'general', 5, 0],
      ]),
      'cho',
    );
    expect(data.end).toEqual({
      winner: 'cho',
      reason: 'score',
      detail: 'low_score',
    });
    // 한은 덤이 있어도 장만 있으면 1.5점이라 초(장만, 0점)보다 높지만 10점 이하라 끝남
    const both = service.getLegalMoves(
      board([
        ['cho', 'general', 3, 9],
        ['han', 'general', 5, 0],
      ]),
      'cho',
    );
    expect(both.end).toEqual({
      winner: 'han',
      reason: 'score',
      detail: 'low_score',
    });
  });

  it('외통이면 한이 이기고 수는 없다', () => {
    const data = service.getLegalMoves(
      board([
        ['cho', 'general', 4, 9],
        ['han', 'general', 3, 0],
        ['han', 'chariot', 0, 9],
        ['han', 'chariot', 0, 8],
      ]),
      'cho',
    );
    expect(data.end).toEqual({
      winner: 'han',
      reason: 'checkmate',
      detail: 'checkmate',
    });
    expect(data.inCheck).toBe(true);
    expect(data.moves).toEqual([]);
  });

  it('이동 힌트(from)에는 한수쉼이 섞이지 않는다', () => {
    const data = service.getLegalMoves(initial, 'cho', { file: 1, rank: 9 });
    expect(data.moves.every((m) => !m.pass)).toBe(true);
    expect(data.moves).toHaveLength(2);
  });

  it('규칙상 있을 수 없는 국면은 거부한다', () => {
    expect(() => service.getLegalMoves(board([]), 'cho')).toThrow(
      BusinessException,
    );
  });
});
