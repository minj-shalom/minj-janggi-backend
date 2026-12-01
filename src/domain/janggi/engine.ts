import { Position, isPass } from './position.js';
import { gameEnd, legalMoves } from './rules.js';
import { Searcher, type SearchOptions, type SearchResult } from './search.js';

export const LEVEL_CODES = [
  'beginner',
  'novice',
  'intermediate',
  'advanced',
  'master',
] as const;
export type LevelCode = (typeof LEVEL_CODES)[number];

/**
 * 난이도별 기본 설정. DB 의 level.engine_options 가 있으면 그 값이 위에 덮여요.
 *
 * - beginner(입문): 1수 앞만 보고(정지 탐색 없음) 자주 아무 수나 둠 → 지켜진 기물도 덥석 잡고 실수가 많음
 * - novice(초급): 2수 앞, 가끔 실수. 바로 잡히는 수는 대체로 피함
 * - intermediate(중급): 4수 앞 + 정지 탐색 + 가지치기, 실수 없음. 전술은 잘 보지만 깊은 수읽기는 한계가 있음
 * - advanced(상급): 시간이 허락하는 한 깊게(반복 심화, 최대 40수) 보는 풀 기능 탐색. 큰 전치표, 널무브, LMR, 킬러/히스토리, 정지 탐색
 * - master(최상): 상급 탐색에 시간 활용 · 전치표 유지 · 한수쉼 줄이기 · 후퇴 가지치기 · LMR/LMP 개선 · 반복 국면 점수 평가 ·
 *   카운터무브 · 히스토리 개선 · 자기 대전으로 튜닝한 위치 점수표를 더한 탐색. 시간 상한은 9.3초(상급은 10초). 자기 대전에서 상급 상대 승률 약 75%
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
  master: {
    maxDepth: 40,
    timeMs: 9300,
    ttBits: 22,
    quiescence: true,
    nullMove: true,
    lateMoveReduction: true,
    futility: true,
    noise: 0,
    blunderRate: 0,
    timeRatio: 0.75,
    partialIteration: true,
    keepTT: true,
    passReduce: true,
    reverseFutility: true,
    lmrLog: true,
    lateMovePruning: true,
    repetitionByScore: true,
    nullAdaptive: true,
    counterMove: true,
    historyMalus: true,
    fastLegal: true,
    tunedEval: true,
    earlyStop: true,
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
    ...extraOptions(base, o),
  };
}

/** 최상용 선택 기능 이름 (기본값에 없고 DB 에서도 켜지 않은 난이도는 결과에 아예 넣지 않음 → 기존 난이도는 그대로) */
const EXTRA_FLAGS = [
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
  'fastLegal',
  'tunedEval',
  'earlyStop',
] as const;

function extraOptions(
  base: SearchOptions,
  o: Record<string, unknown>,
): Partial<SearchOptions> {
  const extra: Partial<SearchOptions> = {};
  if (base.timeRatio !== undefined || o.timeRatio !== undefined)
    extra.timeRatio = clamp(o.timeRatio, 0.2, 0.8, base.timeRatio ?? 0.45);
  for (const name of EXTRA_FLAGS) {
    const value = flag(o[name], base[name] ?? false);
    if (value || base[name] !== undefined) extra[name] = value;
  }
  return extra;
}

/** keepTT 를 쓰는 난이도는 같은 탐색기를 계속 써서 이전 수의 전치표를 이어받음 (스레드 하나당 하나) */
const keptSearchers = new Map<string, Searcher>();
/** 이 시간 동안 엔진을 안 쓰면 탐색기(전치표 약 64MB)를 놓아 메모리를 돌려줌 (ENGINE_IDLE_RELEASE_MS 로 바꿀 수 있음, 0 이면 안 놓음) */
const IDLE_RELEASE_MS = Number(process.env.ENGINE_IDLE_RELEASE_MS ?? 180_000);
let idleTimer: NodeJS.Timeout | undefined;

function scheduleIdleRelease(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = undefined;
  if (!(IDLE_RELEASE_MS > 0) || keptSearchers.size === 0) return;
  idleTimer = setTimeout(() => {
    keptSearchers.clear();
    idleTimer = undefined;
  }, IDLE_RELEASE_MS);
  idleTimer.unref(); // 이 타이머 때문에 프로세스 · 워커가 안 끝나는 일이 없게 함
}

function searcherFor(
  options: SearchOptions,
  random: () => number,
  reuse: boolean,
): Searcher {
  if (!options.keepTT || !reuse) return new Searcher(options, random);
  const key = JSON.stringify(options);
  let searcher = keptSearchers.get(key);
  if (!searcher) {
    // 서로 다른 설정이 쌓여 메모리를 먹지 않게 하나만 둠
    keptSearchers.clear();
    searcher = new Searcher(options, random);
    keptSearchers.set(key, searcher);
  }
  return searcher;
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
  // random 을 직접 넘겼으면(테스트) 재사용하지 않고 매번 새로 만들어 결과가 항상 같게 함
  const result = searcherFor(options, random, random === Math.random).think(
    position,
  );
  scheduleIdleRelease();
  return result;
}
