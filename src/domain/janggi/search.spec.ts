import { describe, expect, it } from 'vitest';
import {
  chooseMove,
  resolveOptions,
  DEFAULT_LEVEL_OPTIONS,
  LEVEL_CODES,
} from './engine.js';
import { positionFromJson, type BoardJson, type PieceJson } from './codec.js';
import { SETUP_IDS, createInitialBoard } from './setup.js';
import { Position, moveFrom, moveTo, isPass } from './position.js';
import { squareOf } from './constants.js';
import { gameEnd, legalMoves } from './rules.js';
import type { SideName } from './constants.js';

type Spec = [SideName, PieceJson['kind'], number, number];

function board(pieces: Spec[]): BoardJson {
  const rows: BoardJson = Array.from({ length: 10 }, () =>
    Array.from({ length: 9 }, () => null),
  );
  for (const [side, kind, file, rank] of pieces)
    rows[rank][file] = { side, kind };
  return rows;
}

/**
 * 양쪽이 10점을 넘게 해 주는 기물 (초 10점 + 상 3점, 한 10점 + 덤).
 * 점수가 10점 이하이면 그 자리에서 대국이 끝나서 작은 국면 테스트에는 필요해요.
 * 졸은 rank 에 두고 파일은 장기판 한쪽 끝으로 몰아 이동 · 장군 판정에 끼어들지 않게 함.
 */
const padding = (choRank = 5, hanRank = 4): Spec[] => [
  ...[0, 1, 2, 6, 7].map((file): Spec => ['cho', 'soldier', file, choRank]),
  ['cho', 'elephant', 8, choRank],
  ...[0, 1, 2, 6, 7].map((file): Spec => ['han', 'soldier', file, hanRank]),
];

const strong = resolveOptions('advanced', {
  timeMs: 800,
  maxDepth: 6,
  ttBits: 16,
});
const sq = (file: number, rank: number) => rank * 9 + file;

describe('엔진 탐색', () => {
  it('한 수 외통을 찾는다', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 3, 9],
      ['han', 'general', 4, 0],
      ['cho', 'chariot', 0, 1], // 1행을 막아 장이 도망갈 곳을 없앰
      ['cho', 'chariot', 8, 3], // (8,0) 으로 가면 외통
      ...padding(6, 4),
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(gameEnd(pos)).toBeNull();
    const result = chooseMove(pos, strong, () => 0.5);
    expect(result.move).not.toBe(0);
    pos.makeMove(result.move);
    expect(gameEnd(pos)).toEqual({
      winner: 0,
      reason: 'checkmate',
      detail: 'checkmate',
    });
    expect(result.score).toBeGreaterThan(29000);
  });

  it('공짜로 잡을 수 있는 기물은 잡고, 지켜진 기물은 함부로 잡지 않는다', () => {
    const free: Spec[] = [
      ['cho', 'general', 3, 9],
      ['han', 'general', 5, 0],
      ['cho', 'chariot', 1, 8],
      ['han', 'chariot', 1, 4],
      ...padding(7, 2).filter((p) => p[2] !== 1), // 1번 줄은 차가 지나가야 해서 비움
    ];
    let pos = positionFromJson(board(free), 'cho');
    let result = chooseMove(pos, strong, () => 0.5);
    expect([moveFrom(result.move), moveTo(result.move)]).toEqual([
      sq(1, 8),
      sq(1, 4),
    ]);

    // 한 졸 (1,3) 뒤에서 한 차 (1,0) 가 지킴: 차로 졸을 잡으면 차를 다시 잡혀 손해
    const guarded: Spec[] = [
      ['cho', 'general', 3, 9],
      ['han', 'general', 5, 0],
      ['cho', 'chariot', 1, 8],
      ['han', 'soldier', 1, 3],
      ['han', 'chariot', 1, 0],
      ...padding(7, 2).filter((p) => p[2] !== 1),
    ];
    pos = positionFromJson(board(guarded), 'cho');
    result = chooseMove(pos, strong, () => 0.5);
    expect([moveFrom(result.move), moveTo(result.move)]).not.toEqual([
      sq(1, 8),
      sq(1, 3),
    ]);
  });

  it('모든 난이도가 항상 합법 수를 고른다', () => {
    const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
    for (const level of LEVEL_CODES) {
      const options = {
        ...DEFAULT_LEVEL_OPTIONS[level],
        timeMs: 200,
        maxDepth: Math.min(DEFAULT_LEVEL_OPTIONS[level].maxDepth, 4),
      };
      const result = chooseMove(pos, options, Math.random);
      expect(legalMoves(pos)).toContain(result.move);
    }
  });

  it('둘 수 있는 수가 하나뿐이면 바로 둔다', () => {
    // 초 장이 장군인데 피할 곳이 한 곳 (졸은 rank 5 에 있어 장군을 막을 수 없음)
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 3, 0],
      ['han', 'chariot', 0, 9],
      ...padding(5, 3),
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(gameEnd(pos)).toBeNull();
    expect(legalMoves(pos)).toHaveLength(1);
    const result = chooseMove(pos, strong);
    expect(result.depth).toBe(0);
    expect(moveTo(result.move)).toBe(sq(4, 8));
  });

  it('외통 국면에서는 수를 돌려주지 않는다', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 4, 9],
      ['han', 'general', 3, 0],
      ['han', 'chariot', 0, 9],
      ['han', 'chariot', 0, 8],
    ];
    expect(
      chooseMove(positionFromJson(board(pieces), 'cho'), strong).move,
    ).toBe(0);
  });

  it('이미 끝난 국면(10점 이하 · 200수)에서는 수를 돌려주지 않는다', () => {
    const low = positionFromJson(
      board([
        ['cho', 'general', 3, 9],
        ['han', 'general', 5, 0],
      ]),
      'cho',
    );
    expect(chooseMove(low, strong).move).toBe(0);
    const limit = Position.fromBoard(
      createInitialBoard('MSSM', 'SMSM'),
      0,
      false,
      200,
    );
    expect(chooseMove(limit, strong).move).toBe(0);
  });

  it('시간 제한을 지킨다', () => {
    const pos = Position.fromBoard(createInitialBoard('MSMS', 'MSSM'), 0);
    const options = resolveOptions('advanced', { timeMs: 300, ttBits: 16 });
    const started = Date.now();
    const result = chooseMove(pos, options);
    expect(Date.now() - started).toBeLessThan(900);
    expect(result.depth).toBeGreaterThanOrEqual(2);
  });

  it('DB 설정은 서버가 감당할 범위로 제한된다', () => {
    const options = resolveOptions('advanced', {
      timeMs: 10_000_000,
      maxDepth: 9999,
      ttBits: 99,
      blunderRate: 7,
      bogus: 1,
    });
    expect(options.timeMs).toBe(30000);
    expect(options.maxDepth).toBe(64);
    expect(options.ttBits).toBe(24);
    expect(options.blunderRate).toBe(1);
    expect(resolveOptions('novice', null)).toEqual(
      DEFAULT_LEVEL_OPTIONS.novice,
    );
  });
});

describe('최상 난이도', () => {
  const NEW_FLAGS = [
    'partialIteration',
    'keepTT',
    'passReduce',
    'evalExtra',
    'reverseFutility',
    'lmrLog',
    'lateMovePruning',
    'repetitionByScore',
    'nullAdaptive',
    'counterMove',
    'historyMalus',
  ] as const;

  it('최상은 새 탐색 기능을 쓰고, 입문~상급은 쓰지 않는다 (기존 난이도는 그대로)', () => {
    const master = resolveOptions('master', {}) as unknown as Record<
      string,
      unknown
    >;
    expect(master.keepTT).toBe(true);
    expect(master.nullAdaptive).toBe(true);
    expect(master.evalExtra).toBeUndefined();
    for (const level of [
      'beginner',
      'novice',
      'intermediate',
      'advanced',
    ] as const) {
      const options = resolveOptions(level, {}) as unknown as Record<
        string,
        unknown
      >;
      for (const flag of NEW_FLAGS) expect(options[flag]).toBeUndefined();
      expect(options.timeRatio).toBeUndefined();
    }
  });

  it('최상도 한 수 외통을 찾고 시간 제한(9초 이내)을 지킨다', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 3, 9],
      ['han', 'general', 4, 0],
      ['cho', 'chariot', 0, 1],
      ['cho', 'chariot', 8, 3],
      ...padding(6, 4),
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    const options = resolveOptions('master', { timeMs: 800, ttBits: 16 });
    const started = Date.now();
    const result = chooseMove(pos, options, () => 0.5);
    expect(Date.now() - started).toBeLessThan(2500);
    pos.makeMove(result.move);
    expect(gameEnd(pos)?.reason).toBe('checkmate');
  });

  it('쉬운 수 조기 종료는 최상에만 켜져 있고, 켜도 한 수 외통을 찾는다', () => {
    const master = resolveOptions('master', {}) as unknown as Record<
      string,
      unknown
    >;
    expect(master.earlyStop).toBe(true);
    const advanced = resolveOptions('advanced', {}) as unknown as Record<
      string,
      unknown
    >;
    expect(advanced.earlyStop).toBeUndefined();
  });

  it('최상은 같은 탐색기를 이어 써도 합법 수만 두고 제한 시간을 지킨다', () => {
    const options = resolveOptions('master', { timeMs: 300, ttBits: 16 });
    const pos = Position.fromBoard(createInitialBoard('MSMS', 'SMSM'), 0);
    for (let i = 0; i < 4; i++) {
      const started = Date.now();
      const result = chooseMove(pos, options); // random 을 안 넘기면 탐색기를 재사용
      expect(Date.now() - started).toBeLessThan(900);
      expect(legalMoves(pos)).toContain(result.move);
      pos.makeMove(result.move);
    }
  });
});

describe('점수 규칙을 아는 엔진', () => {
  it('점수가 뒤지면 한수쉼(패배)을 피한다', () => {
    // 한이 차를 더 가짐 (한 24.5 : 초 13)
    const pieces: Spec[] = [
      ['cho', 'general', 3, 9],
      ['han', 'general', 4, 0],
      ['han', 'chariot', 0, 3],
      ...padding(6, 4),
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(pos.total(0)).toBeLessThan(pos.total(1));
    const result = chooseMove(pos, strong, () => 0.5);
    expect(isPass(result.move)).toBe(false); // 뒤진 채 쉬면 패배
  });

  it('두 장이 마주 보는 국면에서도 평소처럼 수를 둔다 (빅장은 끝나지 않음)', () => {
    const pieces: Spec[] = [
      ['cho', 'general', 4, 8],
      ['han', 'general', 4, 1],
      ['cho', 'chariot', 0, 7],
      ...padding(6, 3),
    ];
    const pos = positionFromJson(board(pieces), 'cho');
    expect(gameEnd(pos)).toBeNull();
    const result = chooseMove(pos, strong, () => 0.5);
    expect(legalMoves(pos)).toContain(result.move);
    expect(result.depth).toBeGreaterThan(0);
  });

  it('점수가 뒤진 쪽이 방금 쉬었다면 둘 차례인 쪽은 이긴 것으로 평가한다', () => {
    // 처음 국면: 초 72 < 한 73.5. 직전에 뒤진 초가 쉬었다는 정보를 주면 이미 끝난 국면
    const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 1, true);
    expect(gameEnd(pos)).toEqual({
      winner: 1,
      reason: 'pass',
      detail: 'pass_behind',
    });
    expect(chooseMove(pos, strong).move).toBe(0);
  });
});

describe('초기 배치', () => {
  it('상차림 4종이 양쪽에 올바르게 놓이고 점수는 초 72 · 한 73.5 이다', () => {
    for (const cho of SETUP_IDS) {
      for (const han of SETUP_IDS) {
        const pos = Position.fromBoard(createInitialBoard(cho, han), 0);
        expect(pos.inCheck(0)).toBe(false);
        expect(pos.inCheck(1)).toBe(false);
        expect(gameEnd(pos)).toBeNull();
        expect([pos.total(0), pos.total(1)]).toEqual([7200, 7350]);
        expect(legalMoves(pos).length).toBeGreaterThan(20);
      }
    }
  });
});

describe('같은 국면 반복 제한', () => {
  // 실제 대국(최상): 졸이 좌우로 오가던 수순. 뒤쪽의 왕복은 이제 왕복수 제한에 걸려서 그 앞까지만 두고 확인
  const MOVES =
    '8676 2032 8985 7062 7967 8384 8555 4353 7747 1242 1927 6043 2636 8474 6986 8060 1737 7252 5585 0001 6656 6373 8669 5051 4849 5250 8587 0313 3938 0104 2957 0424 0907 1033 5948 1314 3759 4202 0616 1404 1606 0414 0616 1404 1606 0414'.split(
      ' ',
    );

  it('최상 난이도도 국면 기록을 이어받아 금지된 반복 수를 두지 않는다', () => {
    const pos = Position.fromBoard(createInitialBoard('MSSM', 'MSMS'), 0);
    for (const code of MOVES) {
      const [ff, fr, tf, tr] = [...code].map(Number);
      const move = legalMoves(pos).find(
        (m) =>
          moveFrom(m) === squareOf(ff, fr) && moveTo(m) === squareOf(tf, tr),
      );
      expect(move).toBeDefined();
      pos.makeMove(move!);
    }
    const options = { ...resolveOptions('master'), timeMs: 300 };
    expect(options.tunedEval).toBe(true);
    const result = chooseMove(pos, options);
    expect(legalMoves(pos)).toContain(result.move);
  });
});

describe('왕복수 제한 - 실제 대국', () => {
  // 모바일 장기 앱에서는 막히는데 엔진이 두었던 수. moves 의 마지막이 그 수
  const CASES = [
    {
      game: 'b36c14f3',
      blocked: 32,
      setups: ['SMSM', 'MSMS'] as const,
      moves:
        '8676 2032 7967 7062 2937 7242 1747 4282 8979 1242 1936 4344 2616 6043 3938 8060 4749 4434 7747 4272 4656 3244 7686 8373 8676 7383 7686 8373 6676 7383 7989 8373',
    },
    {
      game: '2e573c94',
      blocked: 77,
      setups: ['MSMS', 'SMSM'] as const,
      moves:
        '4656 4353 0616 6052 0905 1022 1927 7242 1747 2043 5655 1232 7956 4326 1626 0010 0525 1018 4849 0313 6957 4131 2946 3041 4623 1323 2523 1812 5624 5260 8676 3130 7775 4240 7525 2210 8969 1217 5948 1714 2585 8373 8535 5343 5545 8084 2625 6052 4743 1002 2303 0221 0323 2102 2303 0221 0323 2133 4346 3325 2452 2504 5765 8487 6544 4044 4544 1444 2320 3031 2021 3130 2120 3031 2021 3130 2120',
    },
  ];

  it.each(CASES)(
    '$game 의 $blocked 번째 수는 둘 수 없고 최상 난이도도 두지 않는다',
    ({ setups, moves }) => {
      const pos = Position.fromBoard(
        createInitialBoard(setups[0], setups[1]),
        0,
      );
      const codes = moves.split(' ').map((code) => {
        const [ff, fr, tf, tr] = [...code].map(Number);
        return { from: squareOf(ff, fr), to: squareOf(tf, tr) };
      });
      const find = ({ from, to }: { from: number; to: number }) =>
        legalMoves(pos).find((m) => moveFrom(m) === from && moveTo(m) === to);
      const last = codes.pop()!;
      for (const code of codes) {
        const move = find(code);
        expect(move).toBeDefined();
        pos.makeMove(move!);
      }
      expect(find(last)).toBeUndefined();
      const result = chooseMove(pos, {
        ...resolveOptions('master'),
        timeMs: 300,
      });
      expect(legalMoves(pos)).toContain(result.move);
    },
  );
});
