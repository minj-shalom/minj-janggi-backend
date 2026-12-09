import { describe, expect, it } from 'vitest';
import {
  positionFromJson,
  validatePosition,
  type BoardJson,
  type PieceJson,
} from './codec.js';
import { moveFrom, moveTo, isPass, Position } from './position.js';
import { createInitialBoard } from './setup.js';
import { canPass, countScore, gameEnd, legalMoves } from './rules.js';
import type { SideName } from './constants.js';

type Spec = [SideName, PieceJson['kind'], number, number]; // [진영, 종류, file, rank]

function board(pieces: Spec[]): BoardJson {
  const rows: BoardJson = Array.from({ length: 10 }, () =>
    Array.from({ length: 9 }, () => null),
  );
  for (const [side, kind, file, rank] of pieces)
    rows[rank][file] = { side, kind };
  return rows;
}

/** (file, rank) 칸에서 갈 수 있는 도착 칸들 */
function targets(
  pieces: Spec[],
  turn: SideName,
  file: number,
  rank: number,
): string[] {
  const pos = positionFromJson(board(pieces), turn);
  const from = rank * 9 + file;
  return legalMoves(pos)
    .filter((m) => moveFrom(m) === from && !isPass(m))
    .map((m) => `${moveTo(m) % 9},${Math.floor(moveTo(m) / 9)}`)
    .sort();
}

/** 양쪽이 10점을 넘게 해 주는 기물 (초 13점 · 한 10점+덤). 이동 · 장군 판정에는 영향 없는 먼 칸에 둠 */
const padding = (): Spec[] => [
  ...[0, 1, 2, 6, 7].map((file): Spec => ['cho', 'soldier', file, 6]),
  ['cho', 'elephant', 8, 6],
  ...[0, 1, 2, 6, 7].map((file): Spec => ['han', 'soldier', file, 3]),
];

// 장이 항상 필요해서 모든 국면에 깔아 두는 양쪽 장 (서로 마주 보지 않게 한 줄씩 어긋나게)
const KINGS: Spec[] = [
  ['cho', 'general', 3, 9],
  ['han', 'general', 5, 0],
];

describe('기물 이동 규칙', () => {
  it('차: 궁성 안에서는 대각선으로도 간다', () => {
    const t = targets([...KINGS, ['cho', 'chariot', 3, 7]], 'cho', 3, 7);
    // 위쪽(2,7 은 막힘 없음), 대각선 (4,8) (5,9)
    expect(t).toContain('4,8');
    expect(t).toContain('5,9');
  });

  it('차: 궁성 밖에서는 대각선이 없다', () => {
    const t = targets([...KINGS, ['cho', 'chariot', 2, 6]], 'cho', 2, 6);
    expect(t).not.toContain('3,7');
    expect(t).not.toContain('1,5');
  });

  it('차: 막힌 기물은 넘지 못하고 적은 잡는다', () => {
    const t = targets(
      [
        ...KINGS,
        ['cho', 'chariot', 0, 5],
        ['cho', 'soldier', 0, 3],
        ['han', 'soldier', 4, 5],
      ],
      'cho',
      0,
      5,
    );
    expect(t).toContain('4,5'); // 적 졸 잡기
    expect(t).not.toContain('5,5'); // 그 너머는 못 감
    expect(t).toContain('0,4');
    expect(t).not.toContain('0,3'); // 같은 편
  });

  it('포: 받침 없이는 못 가고, 받침을 하나 넘어 간다', () => {
    const none = targets([...KINGS, ['cho', 'cannon', 1, 7]], 'cho', 1, 7);
    expect(none.filter((s) => s.startsWith('1,'))).toEqual([]); // 세로로 못 감
    const t = targets(
      [
        ...KINGS,
        ['cho', 'cannon', 1, 7],
        ['cho', 'soldier', 1, 5],
        ['han', 'chariot', 1, 1],
      ],
      'cho',
      1,
      7,
    );
    expect(t).toContain('1,4');
    expect(t).toContain('1,2');
    expect(t).toContain('1,1'); // 받침 너머 첫 적(차) 잡기
    expect(t).not.toContain('1,6'); // 받침 앞
    expect(t).not.toContain('1,5');
    expect(t).not.toContain('1,0'); // 잡은 칸 너머는 못 감
  });

  it('포: 포를 받침으로 못 쓰고, 포를 잡지 못한다', () => {
    const asScreen = targets(
      [...KINGS, ['cho', 'cannon', 1, 7], ['han', 'cannon', 1, 4]],
      'cho',
      1,
      7,
    );
    expect(asScreen.filter((s) => s.startsWith('1,'))).toEqual([]);
    const capture = targets(
      [
        ...KINGS,
        ['cho', 'cannon', 1, 7],
        ['cho', 'soldier', 1, 5],
        ['han', 'cannon', 1, 3],
      ],
      'cho',
      1,
      7,
    );
    expect(capture).not.toContain('1,3');
    expect(capture).not.toContain('1,2'); // 포 너머는 못 감
  });

  it('포: 궁성 대각선으로도 받침을 넘어 간다', () => {
    // 한 궁성: 모서리 (3,0) 의 포가 중앙 (4,1) 의 받침을 넘어 반대 모서리 (5,2) 로
    const t = targets(
      [
        ['cho', 'general', 3, 9],
        ['han', 'general', 5, 0],
        ['han', 'cannon', 3, 0],
        ['han', 'soldier', 4, 1],
      ],
      'han',
      3,
      0,
    );
    expect(t).toContain('5,2');
  });

  it('마: 다리가 막히면 그 방향으로 못 간다', () => {
    const open = targets([...KINGS, ['cho', 'horse', 4, 5]], 'cho', 4, 5);
    expect(open).toEqual(
      ['2,4', '2,6', '3,3', '3,7', '5,3', '5,7', '6,4', '6,6'].sort(),
    );
    const blocked = targets(
      [...KINGS, ['cho', 'horse', 4, 5], ['han', 'soldier', 4, 4]],
      'cho',
      4,
      5,
    );
    expect(blocked).not.toContain('3,3');
    expect(blocked).not.toContain('5,3');
    expect(blocked).toContain('2,4');
  });

  it('상: 가는 길 두 칸이 모두 비어야 한다', () => {
    const open = targets([...KINGS, ['cho', 'elephant', 4, 5]], 'cho', 4, 5);
    expect(open).toContain('2,2');
    expect(open).toContain('6,2');
    expect(open).toContain('1,3');
    expect(open).not.toContain('1,4'); // 상은 (±2,±3) 또는 (±3,±2) 칸만 감
    const legBlocked = targets(
      [...KINGS, ['cho', 'elephant', 4, 5], ['han', 'soldier', 4, 4]],
      'cho',
      4,
      5,
    );
    expect(legBlocked).not.toContain('2,2');
    expect(legBlocked).not.toContain('6,2');
    const midBlocked = targets(
      [...KINGS, ['cho', 'elephant', 4, 5], ['han', 'soldier', 3, 3]],
      'cho',
      4,
      5,
    );
    expect(midBlocked).not.toContain('2,2');
    expect(midBlocked).toContain('6,2');
  });

  it('졸 · 병: 앞과 옆으로만 가고, 적 궁성에서는 앞쪽 대각선도 된다', () => {
    const cho = targets([...KINGS, ['cho', 'soldier', 4, 6]], 'cho', 4, 6);
    expect(cho).toEqual(['3,6', '4,5', '5,6']);
    const han = targets([...KINGS, ['han', 'soldier', 4, 3]], 'han', 4, 3);
    expect(han).toEqual(['3,3', '4,4', '5,3']);
    // 초 졸이 한 궁성 모서리 (3,2) 에 있으면 앞쪽 대각선 (4,1) 로도
    const inPalace = targets([...KINGS, ['cho', 'soldier', 3, 2]], 'cho', 3, 2);
    expect(inPalace).toContain('4,1');
    expect(inPalace).toContain('3,1');
    expect(inPalace).not.toContain('3,3'); // 뒤로는 못 감
  });

  it('장 · 사: 궁성 밖으로 못 나가고 궁성 선을 따라 간다', () => {
    // 모서리의 사: 옆 두 칸과 중앙 대각선
    const t = targets([...KINGS, ['cho', 'guard', 3, 7]], 'cho', 3, 7);
    expect(t).toEqual(['3,8', '4,7', '4,8'].sort());
    // 선이 없는 가장자리 중앙(4,7)의 장은 대각선이 없다
    const g = targets(
      [
        ['cho', 'general', 4, 7],
        ['han', 'general', 5, 0],
      ],
      'cho',
      4,
      7,
    );
    expect(g).toEqual(['3,7', '4,8', '5,7'].sort());
  });
});

describe('장군 · 외통 · 한수쉼 · 빅장', () => {
  it('장군이면 피하는 수만 둘 수 있다', () => {
    // 한 차가 초 장의 줄(9행)을 노림
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 3, 0],
      ['han', 'chariot', 0, 9],
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(pos.inCheck(0)).toBe(true);
    const moves = legalMoves(pos).map(
      (m) => `${moveTo(m) % 9},${Math.floor(moveTo(m) / 9)}`,
    );
    expect(moves).toEqual(['4,8']); // 위로 한 칸만 안전 (옆 칸은 모두 차의 줄)
  });

  it('외통: 차 두 대 사다리', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 3, 0],
      ['han', 'chariot', 0, 9],
      ['han', 'chariot', 0, 8],
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(pos.inCheck(0)).toBe(true);
    expect(legalMoves(pos)).toHaveLength(0);
    expect(gameEnd(pos)).toEqual({
      winner: 1,
      reason: 'checkmate',
      detail: 'checkmate',
    });
  });

  it('둘 수가 없고 장군도 아니면 한수쉼만 가능하다', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 5, 0],
      ['han', 'chariot', 3, 1], // 3줄을 막음
      ['han', 'chariot', 5, 1], // 5줄을 막음
      ['han', 'chariot', 0, 8], // 8행을 막음
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(pos.inCheck(0)).toBe(false);
    const moves = legalMoves(pos);
    expect(moves).toHaveLength(1);
    expect(isPass(moves[0])).toBe(true);
  });

  it('두 장이 마주 봐도(빅장) 대국은 끝나지 않고 그대로 이어진다', () => {
    const pos = positionFromJson(
      board([['cho', 'general', 4, 8], ['han', 'general', 4, 1], ...padding()]),
      'cho',
    );
    // 사이에 기물이 없어 마주 보지만 종료 조건이 아님
    expect(gameEnd(pos)).toBeNull();
    expect(legalMoves(pos).length).toBeGreaterThan(1);
  });

  it('장이 옆으로 움직여 마주 보게 되는 수도 합법이고, 두고 나서도 대국은 계속된다', () => {
    const pos = positionFromJson(
      board([['cho', 'general', 3, 8], ['han', 'general', 4, 1], ...padding()]),
      'cho',
    );
    // 초 장 (3,8) → (4,8): 4번 줄에서 두 장이 마주 봄
    const toFacing = legalMoves(pos).find(
      (m) => moveFrom(m) === 8 * 9 + 3 && moveTo(m) === 8 * 9 + 4,
    );
    expect(toFacing).toBeDefined();
    pos.makeMove(toFacing!);
    expect(gameEnd(pos)).toBeNull();
    expect(legalMoves(pos).filter((m) => !isPass(m)).length).toBeGreaterThan(0);
  });

  it('장군을 막다가 자기 장이 열리는 수는 둘 수 없다 (핀)', () => {
    // 초 차가 장과 한 차 사이에 있어서 옆으로 빠지면 장군
    const pieces: Spec[] = [
      ['cho', 'general', 3, 9],
      ['cho', 'chariot', 3, 6],
      ['han', 'general', 5, 0],
      ['han', 'chariot', 3, 1],
    ];
    const t = targets(pieces, 'cho', 3, 6);
    expect(t.every((s) => s.startsWith('3,'))).toBe(true); // 같은 줄 안에서만 움직임
    expect(t).toContain('3,1'); // 한 차를 잡을 수도 있음
  });
});

describe('한수쉼 · 점수 · 종료 규칙', () => {
  const quiet: Spec[] = [...KINGS, ['cho', 'soldier', 4, 6]];

  it('한수쉼은 장군이 아니면 언제든 둘 수 있다 (다른 수가 있어도)', () => {
    const pos = positionFromJson(board(quiet), 'cho');
    expect(canPass(pos)).toBe(true);
    const moves = legalMoves(pos);
    expect(moves.filter((m) => isPass(m))).toHaveLength(1);
    expect(moves.filter((m) => !isPass(m)).length).toBeGreaterThan(0);
    // 한수쉼은 맨 마지막에 들어 있고 장의 칸에서 제자리 수
    expect(isPass(moves[moves.length - 1])).toBe(true);
    expect(moveFrom(moves[moves.length - 1])).toBe(3 + 9 * 9);
  });

  it('장군일 때는 한수쉼을 못 한다', () => {
    const pos = positionFromJson(
      board([
        ['cho', 'general', 4, 9],
        ['han', 'general', 3, 0],
        ['han', 'chariot', 0, 9],
      ]),
      'cho',
    );
    expect(pos.inCheck(0)).toBe(true);
    expect(canPass(pos)).toBe(false);
    expect(legalMoves(pos).some((m) => isPass(m))).toBe(false);
  });

  it('한수쉼은 연달아서도 할 수 있다', () => {
    const pos = positionFromJson(board([...quiet, ...padding()]), 'cho');
    const first = legalMoves(pos).find((m) => isPass(m))!;
    pos.makeMove(first);
    expect(pos.lastPassed).toBe(true);
    expect(canPass(pos)).toBe(true);
    const second = legalMoves(pos).find((m) => isPass(m))!;
    pos.makeMove(second);
    expect(pos.lastPassed).toBe(true);
    expect(pos.plyCount).toBe(2);
    pos.unmakeMove(second);
    pos.unmakeMove(first);
    expect(pos.lastPassed).toBe(false);
    expect(pos.plyCount).toBe(0);
  });

  it('직전 수가 한수쉼이라는 정보가 해시에 반영된다', () => {
    const a = positionFromJson(board(quiet), 'cho', false);
    const b = positionFromJson(board(quiet), 'cho', true);
    expect([a.hashLo, a.hashHi]).not.toEqual([b.hashLo, b.hashHi]);
  });

  it('처음에는 초 72점 · 한 73.5점이고, 기물을 잡히면 점수가 깎인다', () => {
    const start = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
    expect([start.total(0), start.total(1)]).toEqual([7200, 7350]);

    // 초 차가 한 마(5점)를 잡으면 한은 68.5점
    const pos = positionFromJson(
      board([
        ...KINGS,
        ['cho', 'chariot', 0, 5],
        ['han', 'horse', 4, 5],
        ...padding(),
      ]),
      'cho',
    );
    const before = [pos.total(0), pos.total(1)];
    // 차 (0,5) = 45번 칸 → 한 마 (4,5) = 49번 칸
    const capture = legalMoves(pos).find(
      (m) => moveFrom(m) === 45 && moveTo(m) === 49,
    );
    expect(capture).toBeDefined();
    pos.makeMove(capture!);
    expect([pos.total(0), pos.total(1)]).toEqual([before[0], before[1] - 500]);
    pos.unmakeMove(capture!);
    expect([pos.total(0), pos.total(1)]).toEqual(before);
  });

  it('점수가 뒤진 쪽이 한수쉼을 하면 그 쪽이 패배한다', () => {
    // 처음에는 초 72 < 한 73.5 라서 초가 먼저 쉬면 초의 패배
    const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
    expect(gameEnd(pos)).toBeNull();
    pos.makeMove(pos.passMove());
    expect(gameEnd(pos)).toEqual({
      winner: 1,
      reason: 'pass',
      detail: 'pass_behind',
    });
  });

  it('점수가 앞선 쪽이 한수쉼을 하는 것은 괜찮다 (연속으로도)', () => {
    const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
    // 초가 실제 수를 두고, 앞서 있는 한(73.5)이 쉬면 아무 일 없음
    const real = legalMoves(pos).find((m) => !isPass(m))!;
    pos.makeMove(real);
    pos.makeMove(pos.passMove());
    expect(gameEnd(pos)).toBeNull();
    // 이번에는 뒤진 초가 쉬면 초의 패배
    pos.makeMove(pos.passMove());
    expect(gameEnd(pos)).toEqual({
      winner: 1,
      reason: 'pass',
      detail: 'pass_behind',
    });
  });

  it('점수가 같을 수는 없어서 쉬는 쪽이 앞서면 계속된다', () => {
    // 초가 차(13점)를 더 가지면 앞서므로 초가 쉬어도 괜찮음
    const pos = positionFromJson(
      board([...KINGS, ['cho', 'chariot', 0, 5], ...padding()]),
      'cho',
    );
    pos.makeMove(pos.passMove());
    expect(pos.total(0)).toBeGreaterThan(pos.total(1));
    expect(gameEnd(pos)).toBeNull();
  });

  it('어느 한 쪽이 10점 이하가 되면 그 자리에서 끝나고 점수로 승부한다', () => {
    // 초: 장 + 포(7점) = 7점 → 10점 이하. 한: 차 + 마 (18) + 덤 = 19.5점 → 한 승
    const low = positionFromJson(
      board([
        ['cho', 'general', 3, 9],
        ['cho', 'cannon', 1, 7],
        ['han', 'general', 5, 0],
        ['han', 'chariot', 0, 3],
        ['han', 'horse', 7, 3],
      ]),
      'cho',
    );
    expect(low.total(0)).toBe(700);
    expect(gameEnd(low)).toEqual({
      winner: 1,
      reason: 'score',
      detail: 'low_score',
    });

    // 한이 장만 남아 1.5점이면 10점 이하 → 점수가 높은 초가 이김
    const hanLow = positionFromJson(
      board([...KINGS, ['cho', 'chariot', 0, 5], ['cho', 'horse', 8, 6]]),
      'han',
    );
    expect(hanLow.total(1)).toBe(150);
    expect(gameEnd(hanLow)).toEqual({
      winner: 0,
      reason: 'score',
      detail: 'low_score',
    });

    // 정확히 10점도 "10점 이하"
    const ten = positionFromJson(
      board([
        ...KINGS,
        ...[0, 1, 2, 6, 7].map((f): Spec => ['cho', 'soldier', f, 6]),
        ['han', 'horse', 7, 3],
        ['han', 'elephant', 2, 3],
      ]),
      'cho',
    );
    expect(ten.total(0)).toBe(1000);
    expect(gameEnd(ten)?.detail).toBe('low_score');
  });

  it('200수에 도달하면 점수로 승부한다', () => {
    const start = createInitialBoard('MSSM', 'SMSM');
    const before = Position.fromBoard(start, 0, false, 198);
    const move = legalMoves(before).find((m) => !isPass(m))!;
    before.makeMove(move); // 199 수째
    expect(before.plyCount).toBe(199);
    expect(gameEnd(before)).toBeNull();
    // 200 수째(한이 쉬어도 한수쉼도 수로 셈): 점수 73.5 : 72 → 한 승
    before.makeMove(before.passMove());
    expect(before.plyCount).toBe(200);
    expect(gameEnd(before)).toEqual({
      winner: 1,
      reason: 'score',
      detail: 'move_limit',
    });
  });

  it('점수: 기물 점수를 세고 한은 덤 1.5 점을 받는다 (무승부 없음)', () => {
    // 장만 있으면 초 0 : 한 1.5 → 한 승
    let score = countScore(positionFromJson(board(KINGS), 'cho'));
    expect(score).toEqual({ cho: 0, han: 150, winner: 1 });
    // 초가 차(13)를 가지면 13 : 1.5 → 초 승
    score = countScore(
      positionFromJson(board([...KINGS, ['cho', 'chariot', 0, 5]]), 'cho'),
    );
    expect(score).toEqual({ cho: 1300, han: 150, winner: 0 });
    // 사(3점)도 졸(2점)처럼 점수에 들어감
    score = countScore(
      positionFromJson(
        board([...KINGS, ['cho', 'guard', 4, 9], ['han', 'soldier', 8, 5]]),
        'cho',
      ),
    );
    expect(score).toEqual({ cho: 300, han: 350, winner: 1 });
    // 모든 기물: 초 72 : 한 73.5 → 한 승
    const full = Position.fromBoard(createInitialBoard('MSSM', 'MSSM'), 0);
    expect(countScore(full)).toEqual({ cho: 7200, han: 7350, winner: 1 });
  });
});

describe('국면 검증', () => {
  it('정상 국면은 통과한다', () => {
    expect(validatePosition(board(KINGS), 'cho')).toBeNull();
  });

  it('장이 없거나 궁성 밖이면 거부한다', () => {
    expect(
      validatePosition(board([['cho', 'general', 3, 9]]), 'cho'),
    ).not.toBeNull();
    expect(
      validatePosition(
        board([
          ['cho', 'general', 0, 5],
          ['han', 'general', 5, 0],
        ]),
        'cho',
      ),
    ).not.toBeNull();
  });

  it('방금 둔 쪽의 장이 장군이면 거부한다', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 3, 0],
      ['han', 'chariot', 0, 9],
    ];
    expect(validatePosition(board(pieces), 'cho')).toBeNull(); // 초가 둘 차례라 정상
    expect(validatePosition(board(pieces), 'han')).not.toBeNull(); // 한이 둘 차례면 초가 장군을 방치한 것
  });
});

describe('같은 국면 반복 제한', () => {
  // 초 차와 한 장이 각각 세 칸을 도는 국면 (두 칸 왕복은 왕복수 제한에 먼저 걸림)
  const start = () =>
    positionFromJson(
      board([
        ['cho', 'general', 3, 9],
        ['han', 'general', 5, 0],
        ['cho', 'chariot', 8, 9],
        ...padding(),
      ]),
      'cho',
    );
  const play = (
    pos: Position,
    from: [number, number],
    to: [number, number],
  ) => {
    const f = from[1] * 9 + from[0];
    const t = to[1] * 9 + to[0];
    const m = legalMoves(pos).find((x) => moveFrom(x) === f && moveTo(x) === t);
    expect(m).toBeDefined();
    pos.makeMove(m!);
  };
  const canPlay = (
    pos: Position,
    from: [number, number],
    to: [number, number],
  ) =>
    legalMoves(pos).some(
      (x) =>
        moveFrom(x) === from[1] * 9 + from[0] &&
        moveTo(x) === to[1] * 9 + to[0],
    );

  it('같은 국면을 네 번째로 만드는 수는 둘 수 없다', () => {
    const pos = start();
    // 같은 6수 한 바퀴를 세 번 돌면 처음 국면이 네 번째로 돌아오려 함
    const lap = () => {
      play(pos, [8, 9], [8, 8]);
      play(pos, [5, 0], [5, 1]);
      play(pos, [8, 8], [8, 7]);
      play(pos, [5, 1], [4, 1]);
      play(pos, [8, 7], [8, 9]);
    };
    lap();
    play(pos, [4, 1], [5, 0]); // 처음 국면 (2번째) - 허용
    lap();
    expect(canPlay(pos, [4, 1], [5, 0])).toBe(true); // 처음 국면 (3번째) - 아이폰 앱처럼 허용
    play(pos, [4, 1], [5, 0]);
    lap();
    expect(canPlay(pos, [4, 1], [5, 0])).toBe(false); // 처음 국면 (4번째) - 금지
    expect(canPlay(pos, [4, 1], [4, 0])).toBe(true); // 다른 수는 가능
  });

  it('두 번째까지는 허용한다', () => {
    const pos = start();
    play(pos, [8, 9], [8, 8]);
    play(pos, [5, 0], [5, 1]);
    play(pos, [8, 8], [8, 9]);
    play(pos, [5, 1], [5, 0]);
    expect(canPlay(pos, [8, 9], [8, 8])).toBe(true);
  });
});

describe('왕복수 제한', () => {
  type XY = [number, number];
  const start = () =>
    positionFromJson(
      board([
        ['cho', 'general', 3, 9],
        ['han', 'general', 5, 0],
        ['cho', 'chariot', 8, 9],
        ['cho', 'chariot', 0, 9],
        ['han', 'chariot', 0, 2],
        ['cho', 'guard', 3, 8], // 한 차가 지나가며 장군이 되지 않게 막음
        ...padding(),
      ]),
      'cho',
    );
  const find = (pos: Position, from: XY, to: XY) =>
    legalMoves(pos).find(
      (m) =>
        moveFrom(m) === from[1] * 9 + from[0] &&
        moveTo(m) === to[1] * 9 + to[0],
    );
  const play = (pos: Position, from: XY, to: XY) => {
    const m = find(pos, from, to);
    expect(m).toBeDefined();
    pos.makeMove(m!);
  };
  // 상대(한)는 국면이 겹치지 않게 차를 계속 다음 칸으로 옮김
  const han = (pos: Position, step: number) =>
    play(pos, [step, 2], [step + 1, 2]);
  /** 초 차가 (8,8) 에 두 번 들어갔다가 (8,9) 로 나온 국면 */
  const shuttled = () => {
    const pos = start();
    play(pos, [8, 9], [8, 8]);
    han(pos, 0);
    play(pos, [8, 8], [8, 9]);
    han(pos, 1);
    play(pos, [8, 9], [8, 8]);
    han(pos, 2);
    play(pos, [8, 8], [8, 9]);
    han(pos, 3);
    return pos;
  };

  it('같은 칸에 세 번째로 들어가는 왕복은 둘 수 없다', () => {
    const pos = shuttled();
    expect(find(pos, [8, 9], [8, 8])).toBeUndefined();
    expect(find(pos, [8, 9], [8, 7])).toBeDefined(); // 다른 칸은 가능
    expect(find(pos.clone(), [8, 9], [8, 8])).toBeUndefined(); // 복사해도 유지
  });

  it('첫 번째 진입은 어느 칸에서 왔든 센다', () => {
    const pos = start();
    play(pos, [8, 9], [8, 7]);
    han(pos, 0);
    play(pos, [8, 7], [8, 8]); // (8,8) 첫 번째
    han(pos, 1);
    play(pos, [8, 8], [8, 9]);
    han(pos, 2);
    play(pos, [8, 9], [8, 8]); // 두 번째
    han(pos, 3);
    play(pos, [8, 8], [8, 9]);
    han(pos, 4);
    expect(find(pos, [8, 9], [8, 8])).toBeUndefined();
  });

  it('중간에 다른 기물을 두면 처음부터 다시 센다', () => {
    const pos = shuttled();
    play(pos, [0, 9], [0, 8]);
    han(pos, 4);
    expect(find(pos, [8, 9], [8, 8])).toBeDefined();
  });

  it('중간에 한수쉼을 해도 처음부터 다시 센다', () => {
    const pos = shuttled();
    pos.makeMove(pos.passMove());
    han(pos, 4);
    expect(find(pos, [8, 9], [8, 8])).toBeDefined();
  });
});

describe('10점 이하 규칙: 한 번씩 더 둔 뒤 점수로 승부', () => {
  // 실제 대국의 109수 직전 국면 (초 차례). 초의 사가 한의 졸을 잡으면 한이 9.5점이 됨
  const before109 = (): Position =>
    positionFromJson(
      board([
        ['han', 'general', 4, 0],
        ['han', 'guard', 3, 2],
        ['han', 'horse', 3, 5],
        ['han', 'soldier', 4, 7],
        ['cho', 'soldier', 6, 5],
        ['cho', 'guard', 5, 7],
        ['cho', 'general', 4, 9],
        ['cho', 'cannon', 5, 9],
      ]),
      'cho',
    );

  const play = (pos: Position, from: [number, number], to: [number, number]) => {
    const f = from[1] * 9 + from[0];
    const t = to[1] * 9 + to[0];
    const m = legalMoves(pos).find((x) => moveFrom(x) === f && moveTo(x) === t);
    if (m === undefined) throw new Error(`합법 수가 아님: ${from.join(",")} → ${to.join(",")}`);
    pos.makeMove(m);
  };

  it('기물을 잡아 10점 이하가 되어도 바로 끝나지 않는다', () => {
    const pos = before109();
    expect(pos.lowStage).toBe(0);
    play(pos, [5, 7], [4, 7]); // 초의 사가 한의 졸을 잡음 → 한 9.5점
    expect(pos.total(1)).toBe(950);
    expect(pos.lowStage).toBe(1);
    expect(gameEnd(pos)).toBeNull();
  });

  it('10점 이하가 된 쪽이 상대 기물을 잡으면 상대도 한 수 더 둔 뒤 점수로 승부한다', () => {
    const pos = before109();
    play(pos, [5, 7], [4, 7]);
    play(pos, [3, 5], [4, 7]); // 한의 마가 초의 사를 잡음 → 초 9점
    expect(pos.total(0)).toBe(900);
    expect(pos.lowStage).toBe(2);
    expect(gameEnd(pos)).toBeNull();
    play(pos, [4, 9], [4, 8]); // 초가 한 수 더 둠
    expect(gameEnd(pos)).toEqual({
      winner: 1, // 초 9점 < 한 9.5점
      reason: 'score',
      detail: 'low_score',
    });
  });

  it('10점 이하가 된 쪽의 수가 기물을 잡지 않으면 그 수로 끝난다', () => {
    const pos = before109();
    play(pos, [5, 7], [4, 7]);
    play(pos, [4, 0], [4, 1]); // 한이 기물을 잡지 않고 둠
    expect(gameEnd(pos)).toEqual({
      winner: 0, // 초 12점 > 한 9.5점
      reason: 'score',
      detail: 'low_score',
    });
  });

  it('수를 물러도 단계가 되돌아간다', () => {
    const pos = before109();
    const m = legalMoves(pos).find(
      (x) => moveFrom(x) === 7 * 9 + 5 && moveTo(x) === 7 * 9 + 4,
    )!;
    pos.makeMove(m);
    expect(pos.lowStage).toBe(1);
    pos.unmakeMove(m);
    expect(pos.lowStage).toBe(0);
  });
});
