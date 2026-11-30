import { Position, isPass } from './position.js';
import { gameEnd, legalMoves } from './rules.js';
import { Searcher, type SearchOptions, type SearchResult } from './search.js';

export const LEVEL_CODES = [
  'beginner',
  'novice',
  'intermediate',
  'advanced',
] as const;
export type LevelCode = (typeof LEVEL_CODES)[number];

/**
 * 난이도별 기본 설정. DB 의 level.engine_options 가 있으면 그 값이 위에 덮여요.
 *
 * - beginner(입문): 1수 앞만 보고(정지 탐색 없음) 자주 아무 수나 둠 → 지켜진 기물도 덥석 잡고 실수가 많음
 * - novice(초급): 2수 앞, 가끔 실수. 바로 잡히는 수는 대체로 피함
 * - intermediate(중급): 4수 앞 + 정지 탐색 + 가지치기, 실수 없음. 전술은 잘 보지만 깊은 수읽기는 한계가 있음
 * - advanced(상급): 시간이 허락하는 한 깊게(반복 심화, 최대 40수) 보는 풀 기능 탐색. 큰 전치표, 널무브, LMR, 킬러/히스토리, 정지 탐색
 */
export const DEFAULT_LEVEL_OPTIONS: Record<LevelCode, SearchOptions> = {
  beginner: {
    maxDepth: 1,
    timeMs: 500,
    ttBits: 0,
    quiescence: false,
    nullMove: false,
    lateMoveReduction: false,
    futility: false,
    noise: 220,
    blunderRate: 0.35,
  },
  novice: {
    maxDepth: 2,
    timeMs: 1000,
    ttBits: 0,
    quiescence: false,
    nullMove: false,
    lateMoveReduction: false,
    futility: false,
    noise: 90,
    blunderRate: 0.12,
  },
  intermediate: {
    maxDepth: 4,
    timeMs: 2500,
    ttBits: 18,
    quiescence: true,
    nullMove: true,
    lateMoveReduction: true,
    futility: true,
    noise: 0,
    blunderRate: 0,
  },
  advanced: {
    maxDepth: 40,
    timeMs: 10000,
    ttBits: 22,
    quiescence: true,
    nullMove: true,
    lateMoveReduction: true,
    futility: true,
    noise: 0,
    blunderRate: 0,
  },
};

const clamp = (
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** 기본 설정 위에 DB 설정을 덮되, 서버가 감당할 수 있는 범위로 제한해요. */
export function resolveOptions(
  level: LevelCode,
  overrides: unknown = {},
): SearchOptions {
  const base = DEFAULT_LEVEL_OPTIONS[level];
  const o = (
    overrides && typeof overrides === 'object' ? overrides : {}
  ) as Record<string, unknown>;
  return {
    maxDepth: Math.round(clamp(o.maxDepth, 1, 64, base.maxDepth)),
    timeMs: Math.round(clamp(o.timeMs, 50, 30000, base.timeMs)),
    ttBits: Math.round(clamp(o.ttBits, 0, 24, base.ttBits)),
    quiescence: flag(o.quiescence, base.quiescence),
    nullMove: flag(o.nullMove, base.nullMove),
    lateMoveReduction: flag(o.lateMoveReduction, base.lateMoveReduction),
    futility: flag(o.futility, base.futility),
    noise: clamp(o.noise, 0, 1000, base.noise),
    blunderRate: clamp(o.blunderRate, 0, 1, base.blunderRate),
  };
}

/** 국면에서 난이도에 맞는 수를 골라요. 이미 끝난 국면이거나 둘 수 있는 수가 없으면(외통) move 는 0 */
export function chooseMove(
  position: Position,
  options: SearchOptions,
  random: () => number = Math.random,
): SearchResult {
  if (gameEnd(position))
    return { move: 0, score: 0, depth: 0, nodes: 0, elapsedMs: 0 };
  const moves = legalMoves(position);
  if (moves.length === 0)
    return { move: 0, score: -30000, depth: 0, nodes: 0, elapsedMs: 0 };
  // 한수쉼밖에 둘 수 없으면 바로 쉼
  if (moves.length === 1 && isPass(moves[0]))
    return { move: moves[0], score: 0, depth: 0, nodes: 0, elapsedMs: 0 };
  return new Searcher(options, random).think(position);
}
