import { describe, expect, it } from 'vitest';
import { SETUP_IDS, createInitialBoard } from './setup.js';
import { boardToJson, type BoardJson, positionFromJson } from './codec.js';
import { generateMoves } from './movegen.js';
import { MAX_MOVES } from './constants.js';
import { moveFrom, moveTo, isPass, Position } from './position.js';
import { legalMoves } from './rules.js';

/**
 * 엔진과 전혀 다른 방식(좌표 계산)으로 다시 구현한 기준 규칙.
 * 무작위로 둔 수천 개 국면에서 엔진의 수 생성 · 장군 판정과 같은 결과가 나오는지 비교해요.
 */
type Cell = { side: 0 | 1; kind: string } | null;
type Grid = Cell[][];
type Pt = [number, number]; // [file, rank]

const ok = (f: number, r: number) => f >= 0 && f < 9 && r >= 0 && r < 10;
const at = (g: Grid, f: number, r: number): Cell => g[r][f];

function toGrid(json: BoardJson): Grid {
  return json.map((row) =>
    row.map(
      (p) =>
        (p ? { side: p.side === 'cho' ? 0 : 1, kind: p.kind } : null) as Cell,
    ),
  );
}

/** 궁성 대각선 3점 선분들 */
const LINES: Pt[][] = [0, 7].flatMap((py) => [
  [
    [3, py],
    [4, py + 1],
    [5, py + 2],
  ] as Pt[],
  [
    [5, py],
    [4, py + 1],
    [3, py + 2],
  ] as Pt[],
]);

const samePt = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1];

/** p 에서 대각선 선분을 따라 뻗는 줄들 (가까운 칸부터) */
function diagRays(p: Pt): Pt[][] {
  const rays: Pt[][] = [];
  for (const line of LINES) {
    const i = line.findIndex((q) => samePt(q, p));
    if (i < 0) continue;
    const forward = line.slice(i + 1);
    const backward = line.slice(0, i).reverse();
    if (forward.length) rays.push(forward);
    if (backward.length) rays.push(backward);
  }
  return rays;
}

function orthRays(p: Pt): Pt[][] {
  const rays: Pt[][] = [];
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]) {
    const ray: Pt[] = [];
    for (let f = p[0] + dx, r = p[1] + dy; ok(f, r); f += dx, r += dy)
      ray.push([f, r]);
    rays.push(ray);
  }
  return rays;
}

const inPalace = (side: number, f: number, r: number) =>
  f >= 3 && f <= 5 && (side === 0 ? r >= 7 : r <= 2);

function refPseudo(g: Grid, side: 0 | 1): string[] {
  const out: string[] = [];
  const add = (from: Pt, to: Pt) =>
    out.push(`${from[0]},${from[1]}>${to[0]},${to[1]}`);
  const free = (f: number, r: number) => ok(f, r) && at(g, f, r) === null;
  const canLand = (f: number, r: number) =>
    ok(f, r) && (at(g, f, r) === null || at(g, f, r)!.side !== side);

  for (let r = 0; r < 10; r++) {
    for (let f = 0; f < 9; f++) {
      const piece = at(g, f, r);
      if (!piece || piece.side !== side) continue;
      const p: Pt = [f, r];
      switch (piece.kind) {
        case 'general':
        case 'guard': {
          for (const [dx, dy] of [
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
          ]) {
            if (inPalace(side, f + dx, r + dy) && canLand(f + dx, r + dy))
              add(p, [f + dx, r + dy]);
          }
          for (const ray of diagRays(p)) {
            const q = ray[0];
            if (canLand(q[0], q[1])) add(p, q);
          }
          break;
        }
        case 'chariot': {
          for (const ray of [...orthRays(p), ...diagRays(p)]) {
            for (const q of ray) {
              if (at(g, q[0], q[1]) === null) add(p, q);
              else {
                if (at(g, q[0], q[1])!.side !== side) add(p, q);
                break;
              }
            }
          }
          break;
        }
        case 'cannon': {
          for (const ray of [...orthRays(p), ...diagRays(p)]) {
            const screen = ray.findIndex((q) => at(g, q[0], q[1]) !== null);
            if (
              screen < 0 ||
              at(g, ray[screen][0], ray[screen][1])!.kind === 'cannon'
            )
              continue;
            for (const q of ray.slice(screen + 1)) {
              const cell = at(g, q[0], q[1]);
              if (cell === null) add(p, q);
              else {
                if (cell.side !== side && cell.kind !== 'cannon') add(p, q);
                break;
              }
            }
          }
          break;
        }
        case 'horse': {
          for (const [dx, dy] of [
            [1, 2],
            [-1, 2],
            [1, -2],
            [-1, -2],
            [2, 1],
            [-2, 1],
            [2, -1],
            [-2, -1],
          ]) {
            const leg: Pt =
              Math.abs(dy) === 2 ? [f, r + dy / 2] : [f + dx / 2, r];
            if (free(leg[0], leg[1]) && canLand(f + dx, r + dy))
              add(p, [f + dx, r + dy]);
          }
          break;
        }
        case 'elephant': {
          for (const [dx, dy] of [
            [2, 3],
            [-2, 3],
            [2, -3],
            [-2, -3],
            [3, 2],
            [-3, 2],
            [3, -2],
            [-3, -2],
          ]) {
            const sx = Math.sign(dx);
            const sy = Math.sign(dy);
            const legs: Pt[] =
              Math.abs(dy) === 3
                ? [
                    [f, r + sy],
                    [f + sx, r + 2 * sy],
                  ]
                : [
                    [f + sx, r],
                    [f + 2 * sx, r + sy],
                  ];
            if (legs.every((q) => free(q[0], q[1])) && canLand(f + dx, r + dy))
              add(p, [f + dx, r + dy]);
          }
          break;
        }
        case 'soldier': {
          const fwd = side === 0 ? -1 : 1;
          for (const [dx, dy] of [
            [0, fwd],
            [-1, 0],
            [1, 0],
          ])
            if (canLand(f + dx, r + dy)) add(p, [f + dx, r + dy]);
          const enemy = side === 0 ? 1 : 0;
          if (inPalace(enemy, f, r)) {
            for (const ray of diagRays(p)) {
              const q = ray[0];
              if (q[1] - r === fwd && canLand(q[0], q[1])) add(p, q);
            }
          }
          break;
        }
      }
    }
  }
  return out;
}

function refApply(g: Grid, key: string): Grid {
  const [from, to] = key.split('>').map((s) => s.split(',').map(Number));
  const copy = g.map((row) => row.slice());
  copy[to[1]][to[0]] = copy[from[1]][from[0]];
  copy[from[1]][from[0]] = null;
  return copy;
}

function refInCheck(g: Grid, side: 0 | 1): boolean {
  let general: Pt | null = null;
  for (let r = 0; r < 10; r++)
    for (let f = 0; f < 9; f++)
      if (at(g, f, r)?.kind === 'general' && at(g, f, r)!.side === side)
        general = [f, r];
  if (!general) return true;
  const target = `${general[0]},${general[1]}`;
  return refPseudo(g, side === 0 ? 1 : 0).some(
    (k) => k.split('>')[1] === target,
  );
}

const refLegal = (g: Grid, side: 0 | 1): string[] =>
  refPseudo(g, side).filter((k) => !refInCheck(refApply(g, k), side));

function decode(m: number): string {
  return `${moveFrom(m) % 9},${Math.floor(moveFrom(m) / 9)}>${moveTo(m) % 9},${Math.floor(moveTo(m) / 9)}`;
}

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('기준 규칙(독립 구현)과 엔진 비교', () => {
  it('무작위 대국의 모든 국면에서 수 생성 · 합법 수 · 장군 판정이 같다', () => {
    const rnd = mulberry(1234);
    const buffer = new Int32Array(MAX_MOVES);
    let positions = 0;
    let checks = 0;

    for (let game = 0; game < 120; game++) {
      const pick = () => SETUP_IDS[Math.floor(rnd() * 4)];
      let pos = Position.fromBoard(createInitialBoard(pick(), pick()), 0);

      for (let ply = 0; ply < 160; ply++) {
        const grid = toGrid(boardToJson(pos.board));
        const side = pos.side as 0 | 1;

        const n = generateMoves(pos, buffer, false);
        const engine = Array.from(buffer.subarray(0, n), decode).sort();
        const reference = refPseudo(grid, side).sort();
        expect(engine, `pseudo game ${game} ply ${ply}`).toEqual(reference);

        const engineLegal = legalMoves(pos)
          .filter((m) => !isPass(m))
          .map(decode)
          .sort();
        expect(engineLegal, `legal game ${game} ply ${ply}`).toEqual(
          refLegal(grid, side).sort(),
        );

        const inCheck = refInCheck(grid, side);
        if (inCheck) checks++;
        expect(pos.inCheck(side), `check game ${game} ply ${ply}`).toBe(
          inCheck,
        );

        positions++;
        const moves = legalMoves(pos).filter((m) => !isPass(m));
        if (moves.length === 0) break;
        // 가끔은 잡는 수를 우선해서 기물이 줄어드는 끝 국면도 만들어 봄
        const captures = moves.filter((m) => ((m >> 14) & 15) !== 0);
        const choices = captures.length > 0 && rnd() < 0.5 ? captures : moves;
        pos.makeMove(choices[Math.floor(rnd() * choices.length)]);
      }
    }
    expect(positions).toBeGreaterThan(3000);
    expect(checks).toBeGreaterThan(30);
  });

  it('수를 두고 되돌리면 국면(보드 · 해시 · 점수)이 그대로다', () => {
    const rnd = mulberry(99);
    let pos = positionFromJson(
      boardToJson(createInitialBoard('MSSM', 'SMMS')),
      'cho',
    );
    for (let i = 0; i < 80; i++) {
      const moves = legalMoves(pos).filter((m) => !isPass(m));
      if (moves.length === 0) break;
      const before = {
        board: Array.from(pos.board),
        lo: pos.hashLo,
        hi: pos.hashHi,
        score: pos.score,
        side: pos.side,
      };
      for (const m of moves) {
        pos.makeMove(m);
        pos.unmakeMove(m);
        expect(Array.from(pos.board)).toEqual(before.board);
        expect([pos.hashLo, pos.hashHi, pos.score, pos.side]).toEqual([
          before.lo,
          before.hi,
          before.score,
          before.side,
        ]);
      }
      const m = moves[Math.floor(rnd() * moves.length)];
      pos.makeMove(m);
      // 처음부터 다시 계산한 값과 점진 갱신 값이 같아야 함
      const fresh = Position.fromBoard(pos.board, pos.side);
      expect([pos.hashLo, pos.hashHi, pos.score]).toEqual([
        fresh.hashLo,
        fresh.hashHi,
        fresh.score,
      ]);
    }
  });
});
