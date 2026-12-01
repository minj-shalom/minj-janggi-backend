import { describe, expect, it } from 'vitest';
import {
  Position,
  boardToJson,
  generateMoves,
  MAX_MOVES,
  createInitialBoard,
  gameEnd,
  indexToSide,
  isPass,
  kindOf,
  legalMoves,
  moveFrom,
  moveTo,
  sideOf,
  KIND_NAMES,
  type SideName,
} from '../../janggi/index.js';
import { assertResultConsistent, replayGame } from './game-replay.js';
import type { SaveGameDto } from '../presentation/dto/request-dtos/game.request.dto.js';

const pt = (sq: number) => ({ file: sq % 9, rank: Math.floor(sq / 9) });

const moveJson = (
  from: { file: number; rank: number },
  to: { file: number; rank: number },
  piece: { side: SideName; kind: string },
  captured: { side: SideName; kind: string } | null = null,
) => ({ from, to, piece, captured });

/** 시드로 무작위 대국을 두어 수순 JSON 을 만든다. 대국이 끝나는 국면이 되면 멈춘다. */
function playRandom(seed: number, maxPlies: number, passRate = 0) {
  let a = seed;
  const rnd = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
  const moves: any[] = [];
  for (let i = 0; i < maxPlies; i++) {
    if (gameEnd(pos)) break;
    const legal = legalMoves(pos);
    const real = legal.filter((m) => !isPass(m));
    const pass = legal.find((m) => isPass(m));
    // 점수가 앞선 쪽만 가끔 쉰다 (뒤진 채 쉬면 그 자리에서 패배)
    const ahead =
      pass !== undefined && pos.total(pos.side) > pos.total(pos.side ^ 1);
    const m =
      pass !== undefined && (real.length === 0 || (ahead && rnd() < passRate))
        ? pass
        : real[Math.floor(rnd() * real.length)];
    const piece = pos.board[moveFrom(m)];
    const target = pos.board[moveTo(m)];
    moves.push({
      from: pt(moveFrom(m)),
      to: pt(moveTo(m)),
      piece: {
        side: indexToSide(sideOf(piece)),
        kind: KIND_NAMES[kindOf(piece)],
      },
      captured:
        !isPass(m) && target
          ? {
              side: indexToSide(sideOf(target)),
              kind: KIND_NAMES[kindOf(target)],
            }
          : null,
    });
    pos.makeMove(m);
  }
  return { pos, moves };
}

/** 기물을 잡지 않는 수만으로 n 수를 두는 수순 (같은 국면 반복 제한에 걸리지 않게 시드로 고름) */
function quietMoves(n: number) {
  let a = 1;
  const rnd = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
  const moves: any[] = [];
  for (let i = 0; i < n; i++) {
    const quiet = legalMoves(pos).filter(
      (m) => !isPass(m) && pos.board[moveTo(m)] === 0,
    );
    const m = quiet[Math.floor(rnd() * quiet.length)];
    const piece = pos.board[moveFrom(m)];
    moves.push(
      moveJson(pt(moveFrom(m)), pt(moveTo(m)), {
        side: indexToSide(sideOf(piece)),
        kind: KIND_NAMES[kindOf(piece)],
      }),
    );
    pos.makeMove(m);
  }
  return moves;
}

/** moves 를 모두 둔 뒤의 국면 (보드 · 차례 계산용) */
function positionAfter(moves: any[]): Position {
  const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
  for (const move of moves) {
    const m = legalMoves(pos).find(
      (x) =>
        moveFrom(x) === move.from.rank * 9 + move.from.file &&
        moveTo(x) === move.to.rank * 9 + move.to.file,
    );
    if (m === undefined) throw new Error('테스트의 수가 합법이 아닙니다');
    pos.makeMove(m);
  }
  return pos;
}

function dtoOf(
  moves: any[],
  overrides: Partial<SaveGameDto> = {},
  boardMoves: any[] = moves,
): SaveGameDto {
  // boardMoves: 보드 · 차례를 계산할 수순 (수순 자체가 불법인 경우를 만들 때 앞부분만 쓰려고)
  const pos = positionAfter(boardMoves);
  const clock = { mainMs: 300000, periodMs: 30000, periodsLeft: 3 };
  return {
    version: 2,
    createdAt: 0,
    updatedAt: 0,
    status: 'playing',
    level: 'beginner',
    timeControl: { mainSeconds: 300, byoyomiSeconds: 30, byoyomiPeriods: 3 },
    setups: { cho: 'MSSM', han: 'SMSM' },
    players: {
      cho: { side: 'cho', type: 'human', name: '나' },
      han: { side: 'han', type: 'engine', name: 'AI' },
    },
    initialBoard: boardToJson(createInitialBoard('MSSM', 'SMSM')),
    board: boardToJson(pos.board),
    turn: indexToSide(pos.side) as SideName,
    moves,
    clocks: { cho: clock, han: clock },
    result: null,
    ...overrides,
  } as SaveGameDto;
}

const choPass = moveJson(
  { file: 4, rank: 8 },
  { file: 4, rank: 8 },
  { side: 'cho', kind: 'general' },
);
const hanPass = moveJson(
  { file: 4, rank: 1 },
  { file: 4, rank: 1 },
  { side: 'han', kind: 'general' },
);

describe('대국 재생 검증', () => {
  it('처음 점수는 초 72 · 한 73.5 이다', () => {
    const pos = positionAfter([]);
    expect([pos.total(0) / 100, pos.total(1) / 100]).toEqual([72, 73.5]);
  });

  describe('200수 제한', () => {
    it('199수까지는 계속, 200수가 되면 점수로 승부한다 (한 73.5 : 초 72 → 한 승)', () => {
      const at199 = quietMoves(199);
      expect(at199).toHaveLength(199);
      expect(replayGame(dtoOf(at199)).end).toBeNull();

      const all = quietMoves(200);
      expect(all).toHaveLength(200);
      const replay = replayGame(dtoOf(all));
      expect(replay.end).toEqual({
        winner: 'han',
        reason: 'score',
        detail: 'move_limit',
      });

      const good = dtoOf(all, {
        status: 'finished',
        result: { winner: 'han', reason: 'score' },
      });
      expect(() => assertResultConsistent(good, replay)).not.toThrow();
      // 점수가 진 쪽을 승자로 적거나, 기권으로 적거나, 진행 중이라고 하면 거부
      const wrongWinner = dtoOf(all, {
        status: 'finished',
        result: { winner: 'cho', reason: 'score' },
      });
      expect(() => assertResultConsistent(wrongWinner, replay)).toThrow(
        /200수 도달/,
      );
      const resign = dtoOf(all, {
        status: 'finished',
        result: { winner: 'han', reason: 'resign' },
      });
      expect(() => assertResultConsistent(resign, replay)).toThrow();
      expect(() => assertResultConsistent(dtoOf(all), replay)).toThrow();
    });

    it('200수가 넘는 수는 둘 수 없다', () => {
      const tooMany = quietMoves(201);
      expect(tooMany).toHaveLength(201);
      // 보드 · 차례는 200수까지 재생한 결과를 쓰고 수순만 201수로 늘림
      const dto = dtoOf(tooMany, {}, quietMoves(200));
      expect(() => replayGame(dto)).toThrow(/201번째 수: 이미 끝난 대국/);
    });
  });

  describe('한수쉼', () => {
    it('점수가 뒤진 쪽이 한수쉼을 하면 그 쪽이 패배한다', () => {
      // 처음에는 초 72 < 한 73.5 라서 초가 먼저 쉬면 초의 패배
      const moves = [choPass];
      const replay = replayGame(dtoOf(moves));
      expect(replay.end).toEqual({
        winner: 'han',
        reason: 'pass',
        detail: 'pass_behind',
      });

      const good = dtoOf(moves, {
        status: 'finished',
        result: { winner: 'han', reason: 'pass' },
      });
      expect(() => assertResultConsistent(good, replay)).not.toThrow();
      const asScore = dtoOf(moves, {
        status: 'finished',
        result: { winner: 'han', reason: 'score' },
      });
      expect(() => assertResultConsistent(asScore, replay)).toThrow();
      const wrongWinner = dtoOf(moves, {
        status: 'finished',
        result: { winner: 'cho', reason: 'pass' },
      });
      expect(() => assertResultConsistent(wrongWinner, replay)).toThrow();
      expect(() => assertResultConsistent(dtoOf(moves), replay)).toThrow();
    });

    it('점수가 앞선 쪽은 한수쉼을 연달아 해도 된다', () => {
      const choOut = moveJson(
        { file: 1, rank: 9 },
        { file: 0, rank: 7 },
        { side: 'cho', kind: 'horse' },
      );
      const choBack = moveJson(
        { file: 0, rank: 7 },
        { file: 1, rank: 9 },
        { side: 'cho', kind: 'horse' },
      );
      // 한(73.5)이 앞서므로 두 번 쉬어도 대국은 계속
      const moves = [choOut, hanPass, choBack, hanPass];
      const replay = replayGame(dtoOf(moves));
      expect(replay.end).toBeNull();
      expect(replay.turn).toBe('cho');
    });

    it('뒤진 쪽이 쉬어서 끝난 대국에는 수를 더 둘 수 없다', () => {
      const dto = dtoOf([choPass, hanPass], {}, [choPass]);
      expect(() => replayGame(dto)).toThrow(/2번째 수: 이미 끝난 대국/);
    });
  });

  describe('장군 · 멍군', () => {
    /** 무작위 대국에서 둘 차례인 쪽이 장군을 받은(대국은 안 끝난) 국면을 찾는다 */
    function findCheckPosition() {
      for (let seed = 1; seed < 600; seed++) {
        let a = seed;
        const rnd = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
        const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
        const moves: any[] = [];
        for (let i = 0; i < 120 && !gameEnd(pos); i++) {
          if (pos.inCheck(pos.side)) return { pos, moves };
          const real = legalMoves(pos).filter((m) => !isPass(m));
          if (real.length === 0) break;
          const m = real[Math.floor(rnd() * real.length)];
          const piece = pos.board[moveFrom(m)];
          const target = pos.board[moveTo(m)];
          moves.push({
            from: pt(moveFrom(m)),
            to: pt(moveTo(m)),
            piece: {
              side: indexToSide(sideOf(piece)),
              kind: KIND_NAMES[kindOf(piece)],
            },
            captured: target
              ? {
                  side: indexToSide(sideOf(target)),
                  kind: KIND_NAMES[kindOf(target)],
                }
              : null,
          });
          pos.makeMove(m);
        }
      }
      throw new Error('장군 국면을 찾지 못했습니다');
    }

    it('장군을 받은 쪽은 장을 지키는 수만 합법이고 한수쉼은 할 수 없다', () => {
      const { pos } = findCheckPosition();
      expect(pos.inCheck(pos.side)).toBe(true);
      const side = pos.side;
      const legal = legalMoves(pos);
      expect(legal.some((m) => isPass(m))).toBe(false);
      expect(legal.length).toBeGreaterThan(0);
      for (const m of legal) {
        pos.makeMove(m);
        // 둔 뒤에는 내 장이 더 이상 장군이 아니어야 함 (= 멍군)
        expect(pos.inCheck(side)).toBe(false);
        pos.unmakeMove(m);
      }
    });

    it('장군을 받고 멍군이 아닌 수나 한수쉼을 둔 대국은 서버가 거부한다', () => {
      const { pos, moves } = findCheckPosition();
      const legal = new Set(legalMoves(pos));
      const buffer = new Int32Array(MAX_MOVES);
      const count = generateMoves(pos, buffer, false);
      let ignored: number | undefined;
      for (let i = 0; i < count; i++)
        if (!legal.has(buffer[i])) ignored = buffer[i];
      expect(ignored).toBeDefined(); // 장군을 무시하는(장을 지키지 못하는) 수
      const piece = pos.board[moveFrom(ignored!)];
      const target = pos.board[moveTo(ignored!)];
      const bad = moveJson(
        pt(moveFrom(ignored!)),
        pt(moveTo(ignored!)),
        { side: indexToSide(sideOf(piece)), kind: KIND_NAMES[kindOf(piece)] },
        target
          ? {
              side: indexToSide(sideOf(target)),
              kind: KIND_NAMES[kindOf(target)],
            }
          : null,
      );
      expect(() => replayGame(dtoOf([...moves, bad], {}, moves))).toThrow(
        /장기 규칙에 맞지 않는 수/,
      );

      // 장군인데 한수쉼으로 넘어가는 것도 불가
      const general = pt(pos.generals[pos.side]);
      const pass = moveJson(general, general, {
        side: indexToSide(pos.side),
        kind: 'general',
      });
      expect(() => replayGame(dtoOf([...moves, pass], {}, moves))).toThrow(
        /장기 규칙에 맞지 않는 수/,
      );
    });
  });

  describe('결과 일관성', () => {
    it('끝나지 않은 국면은 기권 · 시간패로만 끝낼 수 있고 점수 · 한수쉼 사유는 쓸 수 없다', () => {
      const { moves } = playRandom(3, 6);
      const replay = replayGame(dtoOf(moves));
      expect(replay.end).toBeNull();
      const resign = dtoOf(moves, {
        status: 'finished',
        result: { winner: 'han', reason: 'resign' },
      });
      expect(() => assertResultConsistent(resign, replay)).not.toThrow();
      const timeout = dtoOf(moves, {
        status: 'finished',
        result: { winner: 'cho', reason: 'timeout' },
      });
      expect(() => assertResultConsistent(timeout, replay)).not.toThrow();
      for (const reason of ['score', 'pass', 'checkmate'] as const) {
        const bad = dtoOf(moves, {
          status: 'finished',
          result: { winner: 'cho', reason },
        });
        expect(() => assertResultConsistent(bad, replay)).toThrow();
      }
      expect(() => assertResultConsistent(dtoOf(moves), replay)).not.toThrow();
    });

    it('무작위 대국이 끝난 국면은 규칙이 정한 결과로만 저장할 수 있다', () => {
      let ended = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const { pos, moves } = playRandom(seed, 220, 0.1);
        const end = gameEnd(pos);
        if (!end) continue;
        ended++;
        const winner = indexToSide(end.winner);
        const replay = replayGame(dtoOf(moves));
        expect(replay.end?.winner).toBe(winner);
        const good = dtoOf(moves, {
          status: 'finished',
          result: { winner, reason: end.reason },
        });
        expect(() => assertResultConsistent(good, replay)).not.toThrow();
        const other: SideName = winner === 'cho' ? 'han' : 'cho';
        const bad = dtoOf(moves, {
          status: 'finished',
          result: { winner: other, reason: end.reason },
        });
        expect(() => assertResultConsistent(bad, replay)).toThrow();
      }
      expect(ended).toBeGreaterThan(10);
    });
  });
});
