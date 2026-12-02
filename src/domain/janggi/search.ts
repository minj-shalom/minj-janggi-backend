import {
  CANNON,
  CHARIOT,
  CHO,
  GAME_MOVE_LIMIT,
  GENERAL,
  HAN,
  HORSE,
  KIND_VALUE,
  LOW_SCORE_LIMIT,
  MAX_MOVES,
  ORDER_VALUE,
} from './constants.js';
import { generateMoves } from './movegen.js';
import {
  isPass,
  Position,
  moveCaptured,
  moveFrom,
  movePiece,
  moveTo,
} from './position.js';
import { legalMoves } from './rules.js';
import { KING_DANGER, RAYS } from './tables.js';
import { PST_TUNED } from './pst-tuned.js';

/** 난이도마다 다르게 주는 탐색 설정 */
export interface SearchOptions {
  /** 최대 탐색 깊이(수) */
  maxDepth: number;
  /** 생각하는 시간 상한(ms) */
  timeMs: number;
  /** 전치표 크기 (2 의 거듭제곱 개수의 지수, 0 이면 쓰지 않음) */
  ttBits: number;
  /** 정지 탐색(잡기 · 장군 응수가 끝날 때까지 더 보기) */
  quiescence: boolean;
  /** 널무브 가지치기 */
  nullMove: boolean;
  /** 후순위 수 깊이 줄이기(LMR) */
  lateMoveReduction: boolean;
  /** 얕은 깊이의 무의미한 수 건너뛰기 */
  futility: boolean;
  /** 루트 수 점수에 더하는 무작위 폭(cp) - 실수를 흉내냄 */
  noise: number;
  /** 아무 합법 수나 두는 확률(0~1) - 큰 실수를 흉내냄 */
  blunderRate: number;
  /* ---- 아래는 최상 난이도용 선택 기능 (생략하면 꺼짐 = 기존 난이도와 똑같이 동작) ---- */
  /** 다음 깊이를 시작하는 시간 비율 상한(기본 0.45). 이 비율이 지나면 더 깊게 보지 않음 */
  timeRatio?: number;
  /** 깊이를 다 못 마쳐도, 이미 끝까지 확인한 더 나은 수가 있으면 그 수를 씀 */
  partialIteration?: boolean;
  /** 수와 수 사이에 전치표(와 히스토리)를 비우지 않고 이어서 씀 (같은 Searcher 를 계속 쓸 때) */
  keepTT?: boolean;
  /** 한수쉼 수를 후순위 수처럼 줄여서(LMR) 영(0)창으로 먼저 탐색 */
  passReduce?: boolean;
  /** 평가 함수에 차의 기동성 · 궁성 수비 등 추가 항목을 더함 */
  evalExtra?: boolean;
  /** 후퇴 가지치기: 정적 평가가 베타를 크게 넘는 얕은 가지는 더 보지 않음 */
  reverseFutility?: boolean;
  /** 후순위 수 깊이 줄이기를 깊이 · 순번에 따라 로그 식으로 */
  lmrLog?: boolean;
  /** 얕은 깊이에서 순번이 한참 뒤인 조용한 수는 건너뜀 */
  lateMovePruning?: boolean;
  /** 같은 국면 반복을 무승부(0)가 아니라 점수 승부로 평가 (무승부가 없는 규칙) */
  repetitionByScore?: boolean;
  /** 장군이 아니고 장과 상관없는 수는 장 안전 검사를 건너뜀 (결과는 같고 더 빠름) */
  fastLegal?: boolean;
  /** 쉬운 수 조기 종료: 최선 수와 점수가 여러 깊이에서 계속 같으면 남은 시간을 쓰지 않고 끝냄 (CPU 절약) */
  earlyStop?: boolean;
  /** 자기 대전으로 튜닝한 위치 점수표를 씀 */
  tunedEval?: boolean;
  /** 널무브 깊이 감소를 깊이에 비례해 키움 */
  nullAdaptive?: boolean;
  /** 카운터무브: 상대 직전 수에 잘 통했던 응수를 먼저 봄 */
  counterMove?: boolean;
  /** 히스토리 갱신 개선: 컷오프를 낸 수는 올리고, 그 전에 시도한 조용한 수는 내림 */
  historyMalus?: boolean;
}

export interface SearchResult {
  /** 고른 수 (둘 수 없으면 0) */
  move: number;
  /** 둘 차례인 쪽 기준 점수(cp). 외통 근처는 ±30000 에 가까움 */
  score: number;
  /** 끝까지 마친 탐색 깊이 */
  depth: number;
  nodes: number;
  elapsedMs: number;
}

const INF = 32000;
const MATE = 30000;
const MAX_PLY = 96;
const TEMPO = 8;
/** 차가 갈 수 있는 칸 하나당 점수(cp) */
const CHARIOT_MOBILITY = 3;
/** 점수로 승부가 나는 국면(200수 · 10점 이하 · 한수쉼 패배)의 점수 크기. 외통(±30000)보다는 작음 */
const SCORE_WIN = 29000;

const FLAG_EXACT = 0;
const FLAG_LOWER = 1;
const FLAG_UPPER = 2;

const FUTILITY_MARGIN = [0, 350, 700];
/** 쉬운 수 조기 종료: 최선 수가 이 횟수만큼 연속으로 같고 점수 변화가 작을 때만, 시간의 일정 비율이 지난 뒤에 멈춤 */
const EARLY_STOP_STABLE_DEPTHS = 4;
const EARLY_STOP_SCORE_SPREAD = 25;
const EARLY_STOP_MIN_DEPTH = 7;
const EARLY_STOP_MIN_TIME_RATIO = 0.25;
/** 후퇴 가지치기: 깊이 하나당 여유 점수(cp) */
const RFP_MARGIN = 130;
/** 얕은 깊이(1~3)에서 이 순번 이후의 조용한 수는 건너뜀 */
const LMP_LIMIT = [0, 10, 16, 24];
/** 반복 국면이 점수 승부로 정해질 때의 평가(cp) */
const REPETITION_SCORE = 250;
/** LMR 줄일 깊이 표: [깊이][순번] */
const LMR_TABLE: Uint8Array[] = Array.from({ length: 64 }, (_, d) =>
  Uint8Array.from({ length: 64 }, (_, n) =>
    d < 3 || n < 3 ? 0 : Math.floor(0.5 + (Math.log(d) * Math.log(n)) / 2),
  ),
);

const mateToTT = (score: number, ply: number): number =>
  score >= MATE - MAX_PLY
    ? score + ply
    : score <= -(MATE - MAX_PLY)
      ? score - ply
      : score;
const mateFromTT = (score: number, ply: number): number =>
  score >= MATE - MAX_PLY
    ? score - ply
    : score <= -(MATE - MAX_PLY)
      ? score + ply
      : score;

/** 장기 탐색기: 알파-베타(PVS) + 반복 심화 + 전치표 + 수 정렬 + 정지 탐색 + 널무브 + LMR */
export class Searcher {
  private pos!: Position;
  private nodes = 0;
  private stopped = false;
  private deadline = 0;
  private extensionLimit = MAX_PLY;

  private readonly moves: Int32Array[] = Array.from(
    { length: MAX_PLY + 2 },
    () => new Int32Array(MAX_MOVES),
  );
  private readonly scores: Int32Array[] = Array.from(
    { length: MAX_PLY + 2 },
    () => new Int32Array(MAX_MOVES),
  );
  private readonly pathLo = new Int32Array(MAX_PLY + 2);
  private readonly pathHi = new Int32Array(MAX_PLY + 2);
  private readonly killers = new Int32Array((MAX_PLY + 2) * 2);
  private readonly history = new Int32Array(2 * 90 * 90);
  /** 직전 수(from*90+to) → 그에 잘 통한 응수 */
  private readonly counters = new Int32Array(90 * 90);
  /** 탐색 경로의 각 단계에서 둔 수 (카운터무브용) */
  private readonly lastMove = new Int32Array(MAX_PLY + 2);
  /** 한 노드에서 시도한 조용한 수 (히스토리 감점용) */
  private readonly triedQuiet: Int32Array[] = Array.from(
    { length: MAX_PLY + 2 },
    () => new Int32Array(64),
  );

  private readonly ttMask: number;
  private readonly ttKey: Int32Array;
  private readonly ttMove: Int32Array;
  private readonly ttScore: Int32Array;
  private readonly ttMeta: Int32Array;

  constructor(
    private readonly options: SearchOptions,
    private readonly random: () => number = Math.random,
  ) {
    const size = options.ttBits > 0 ? 1 << options.ttBits : 1;
    this.ttMask = size - 1;
    this.ttKey = new Int32Array(size);
    this.ttMove = new Int32Array(size);
    this.ttScore = new Int32Array(size);
    this.ttMeta = new Int32Array(size).fill(-1);
  }

  /** 국면에서 둘 수를 골라요. */
  think(position: Position): SearchResult {
    const started = Date.now();
    if (this.options.tunedEval) {
      this.pos = Position.fromBoard(
        position.board,
        position.side,
        position.lastPassed,
        position.plyCount,
        PST_TUNED,
      );
      // 같은 국면 반복 제한이 엔진에도 똑같이 적용되도록 국면 기록을 이어 줌 (빠뜨리면 금지된 반복 수를 합법으로 보고 둠)
      this.pos.importHistory(position.exportHistory());
    } else {
      this.pos = position.clone();
    }
    this.nodes = 0;
    this.stopped = false;
    this.deadline = started + this.options.timeMs;
    this.killers.fill(0);
    this.counters.fill(0);
    this.lastMove.fill(0);
    if (this.options.keepTT) {
      // 이전 수의 정보를 이어 쓰되, 히스토리는 절반으로 줄여 오래된 정보의 영향을 낮춤
      for (let i = 0; i < this.history.length; i++) this.history[i] >>= 1;
    } else {
      this.history.fill(0);
      if (this.options.ttBits > 0) this.ttMeta.fill(-1);
    }

    const rootMoves = legalMoves(this.pos);
    const finish = (
      move: number,
      score: number,
      depth: number,
    ): SearchResult => ({
      move,
      score,
      depth,
      nodes: this.nodes,
      elapsedMs: Date.now() - started,
    });
    if (rootMoves.length === 0) return finish(0, -MATE, 0); // 외통
    if (rootMoves.length === 1) return finish(rootMoves[0], 0, 0);

    // 실수를 흉내내는 난이도: 모든 수의 점수를 구해서 흔들어 고름
    if (this.options.noise > 0 || this.options.blunderRate > 0) {
      return this.thinkWithMistakes(rootMoves, finish);
    }
    return this.iterate(rootMoves, finish);
  }

  /* ------------------------------ 루트 ------------------------------ */

  private thinkWithMistakes(
    allMoves: number[],
    finish: (move: number, score: number, depth: number) => SearchResult,
  ): SearchResult {
    // 실수하는 난이도는 쉬운 수가 없을 때가 아니면 한수쉼을 두지 않음 (장군 · 교착이 아닌데 쉬면 어색함)
    const real = allMoves.filter((m) => !isPass(m));
    const rootMoves = real.length > 0 ? real : allMoves;
    if (this.random() < this.options.blunderRate) {
      return finish(
        rootMoves[Math.floor(this.random() * rootMoves.length)],
        0,
        0,
      );
    }
    const depth = Math.max(1, this.options.maxDepth);
    let best = rootMoves[0];
    let bestScore = -Infinity;
    let realScore = 0;
    for (const m of rootMoves) {
      this.pos.makeMove(m);
      const score = -this.search(depth - 1, -INF, INF, 1, true);
      this.pos.unmakeMove(m);
      const noisy = score + (this.random() * 2 - 1) * this.options.noise;
      if (noisy > bestScore) {
        bestScore = noisy;
        best = m;
        realScore = score;
      }
    }
    return finish(best, realScore, depth);
  }

  private iterate(
    rootMoves: number[],
    finish: (move: number, score: number, depth: number) => SearchResult,
  ): SearchResult {
    const pos = this.pos;
    this.orderRoot(rootMoves, 0);
    let bestMove = rootMoves[0];
    let bestScore = 0;
    let completed = 0;
    const started = Date.now();
    const doneMoves: number[] = [];
    const doneScores: number[] = [];

    for (let depth = 1; depth <= this.options.maxDepth; depth++) {
      this.extensionLimit = depth * 2 + 8;
      let alpha = -INF;
      let beta = INF;
      if (depth >= 5) {
        alpha = bestScore - 40;
        beta = bestScore + 40;
      }

      let iterMove = 0;
      let iterScore = -INF;
      // 창(aspiration)을 벗어나면 넓혀서 다시 탐색
      for (;;) {
        iterMove = 0;
        iterScore = -INF;
        let a = alpha;
        for (let i = 0; i < rootMoves.length; i++) {
          const m = rootMoves[i];
          pos.makeMove(m);
          let score: number;
          if (i === 0) {
            score = -this.search(depth - 1, -beta, -a, 1, true);
          } else {
            score = -this.search(depth - 1, -a - 1, -a, 1, true);
            if (score > a && score < beta && !this.stopped)
              score = -this.search(depth - 1, -beta, -a, 1, true);
          }
          pos.unmakeMove(m);
          if (this.stopped) break;
          if (score > iterScore) {
            iterScore = score;
            iterMove = m;
            if (score > a) a = score;
          }
          if (a >= beta) break;
        }
        if (this.stopped) {
          // 시간이 다 돼서 이 깊이를 못 마쳤어도, 끝까지 확인한 수가 창 안의 점수를 냈다면 그 수가 더 믿을 만함
          if (
            this.options.partialIteration &&
            iterMove !== 0 &&
            iterScore > alpha &&
            iterScore < beta
          ) {
            bestMove = iterMove;
            bestScore = iterScore;
          }
          break;
        }
        if (iterScore <= alpha && alpha > -INF) {
          alpha = -INF;
          continue;
        }
        if (iterScore >= beta && beta < INF) {
          beta = INF;
          continue;
        }
        break;
      }
      if (this.stopped) break;

      bestMove = iterMove;
      bestScore = iterScore;
      completed = depth;
      this.orderRoot(rootMoves, bestMove);

      if (Math.abs(bestScore) >= MATE - MAX_PLY) break; // 외통을 찾았거나 피할 수 없음
      if (this.options.earlyStop) {
        doneMoves.push(bestMove);
        doneScores.push(bestScore);
        const n = doneMoves.length;
        if (
          depth >= EARLY_STOP_MIN_DEPTH &&
          n >= EARLY_STOP_STABLE_DEPTHS &&
          Date.now() - started >=
            this.options.timeMs * EARLY_STOP_MIN_TIME_RATIO
        ) {
          let stable = true;
          let lo = Infinity;
          let hi = -Infinity;
          for (let i = n - EARLY_STOP_STABLE_DEPTHS; i < n; i++) {
            if (doneMoves[i] !== bestMove) stable = false;
            lo = Math.min(lo, doneScores[i]);
            hi = Math.max(hi, doneScores[i]);
          }
          if (stable && hi - lo <= EARLY_STOP_SCORE_SPREAD) break;
        }
      }
      // 다음 깊이는 보통 3 배쯤 걸리므로 시간이 절반 가까이 지났으면 멈춤
      if (
        Date.now() - started >
        this.options.timeMs * (this.options.timeRatio ?? 0.45)
      )
        break;
    }
    return finish(bestMove, bestScore, completed);
  }

  private orderRoot(rootMoves: number[], first: number): void {
    // 잡는 수 · 가치 큰 수를 앞에, 이전 최선 수를 맨 앞에
    const key = (m: number) =>
      m === first
        ? 1e9
        : moveCaptured(m) !== 0
          ? 1e6 +
            ORDER_VALUE[moveCaptured(m) & 7] * 10 -
            KIND_VALUE[movePiece(m) & 7] / 10
          : 0;
    rootMoves.sort((a, b) => key(b) - key(a));
  }

  /* ------------------------------ 탐색 ------------------------------ */

  private evaluate(): number {
    const pos = this.pos;
    const score = this.options.evalExtra
      ? pos.score + this.extraEval()
      : pos.score;
    return (pos.side === CHO ? score : -score) + TEMPO;
  }

  /** 추가 평가 항목 (초 기준 점수): 차의 기동성 */
  private extraEval(): number {
    const board = this.pos.board;
    let sum = 0;
    for (let sq = 0; sq < 90; sq++) {
      const p = board[sq];
      if ((p & 7) !== CHARIOT) continue;
      const rays = RAYS[sq];
      let mobility = 0;
      for (let r = 0; r < rays.length; r++) {
        const ray = rays[r];
        for (let j = 0; j < ray.length; j++) {
          const t = board[ray[j]];
          if (t === 0) mobility++;
          else {
            if (t >> 3 !== p >> 3) mobility++;
            break;
          }
        }
      }
      const bonus = CHARIOT_MOBILITY * Math.min(mobility, 14);
      sum += p >> 3 === CHO ? bonus : -bonus;
    }
    return sum;
  }

  /**
   * 규칙으로 이미 끝난 국면이면 둘 차례인 쪽 기준 점수(이기면 +, 지면 -), 아니면 null.
   * (외통은 수를 생성하면서 따로 판정)
   * - 점수가 뒤진 쪽이 방금 한수쉼을 했다면 그 쪽이 진 것
   * - 10점 이하가 된 쪽이 있거나 200수에 도달하면 점수가 앞선 쪽이 이김 (두 장이 마주 보는 빅장은 끝나지 않음)
   */
  private terminalScore(): number | null {
    const pos = this.pos;
    const side = pos.side;
    if (pos.lastPassed && pos.total(side ^ 1) < pos.total(side))
      return SCORE_WIN;
    const cho = pos.total(CHO);
    const han = pos.total(HAN);
    if (
      cho <= LOW_SCORE_LIMIT ||
      han <= LOW_SCORE_LIMIT ||
      pos.plyCount >= GAME_MOVE_LIMIT
    ) {
      return (cho > han ? CHO : HAN) === side ? SCORE_WIN : -SCORE_WIN;
    }
    return null;
  }

  private hasHeavyPiece(side: number): boolean {
    const board = this.pos.board;
    for (let sq = 0; sq < 90; sq++) {
      const p = board[sq];
      if (p === 0 || p >> 3 !== side) continue;
      const kind = p & 7;
      if (kind === CHARIOT || kind === CANNON || kind === HORSE) return true;
    }
    return false;
  }

  private scoreMoves(ply: number, count: number, ttMove: number): void {
    const moves = this.moves[ply];
    const scores = this.scores[ply];
    const side = this.pos.side;
    const k1 = this.killers[ply * 2];
    const k2 = this.killers[ply * 2 + 1];
    let counter = 0;
    if (this.options.counterMove && ply > 0) {
      const prev = this.lastMove[ply - 1];
      if (prev !== 0 && !isPass(prev))
        counter = this.counters[moveFrom(prev) * 90 + moveTo(prev)];
    }
    for (let i = 0; i < count; i++) {
      const m = moves[i];
      const cap = moveCaptured(m);
      if (m === ttMove) scores[i] = 1e8;
      else if (cap !== 0)
        scores[i] =
          1e6 + ORDER_VALUE[cap & 7] * 10 - KIND_VALUE[movePiece(m) & 7] / 10;
      else if (m === k1) scores[i] = 9e5;
      else if (m === k2) scores[i] = 8e5;
      else if (counter !== 0 && m === counter) scores[i] = 7e5;
      else scores[i] = this.history[side * 8100 + moveFrom(m) * 90 + moveTo(m)];
    }
  }

  /** i 번째 이후에서 점수가 가장 큰 수를 i 번째로 */
  private pick(ply: number, i: number, count: number): number {
    const moves = this.moves[ply];
    const scores = this.scores[ply];
    let best = i;
    for (let j = i + 1; j < count; j++) if (scores[j] > scores[best]) best = j;
    if (best !== i) {
      const m = moves[i];
      moves[i] = moves[best];
      moves[best] = m;
      const s = scores[i];
      scores[i] = scores[best];
      scores[best] = s;
    }
    return moves[i];
  }

  private search(
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    canNull: boolean,
  ): number {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline)
      this.stopped = true;
    if (this.stopped) return 0;
    const pos = this.pos;

    // 점수로 승부가 나는 국면 (무승부는 없음)
    const terminal = this.terminalScore();
    if (terminal !== null) return terminal;
    // 같은 국면이 탐색 경로에 다시 나오면 무승부로 봄
    const hashLo = pos.hashLo;
    const hashHi = pos.hashHi;
    for (let i = ply - 2; i >= 0; i -= 2) {
      if (this.pathLo[i] === hashLo && this.pathHi[i] === hashHi) {
        if (!this.options.repetitionByScore) return 0;
        // 무승부가 없으므로 반복되면 그대로 200수까지 가서 점수가 앞선 쪽이 이김
        return pos.total(pos.side) > pos.total(pos.side ^ 1)
          ? REPETITION_SCORE
          : -REPETITION_SCORE;
      }
    }
    this.pathLo[ply] = hashLo;
    this.pathHi[ply] = hashHi;
    if (ply >= MAX_PLY - 1) return this.evaluate();

    const side = pos.side;
    const inCheck = pos.isAttacked(pos.generals[side], side ^ 1);
    if (inCheck && ply < this.extensionLimit) depth++;
    if (depth <= 0)
      return this.options.quiescence
        ? this.quiescence(alpha, beta, ply)
        : this.evaluate();

    // 거리 가지치기: 더 빠른 외통을 이미 찾았으면 이 가지는 볼 필요 없음
    if (alpha < -MATE + ply) alpha = -MATE + ply;
    if (beta > MATE - ply - 1) beta = MATE - ply - 1;
    if (alpha >= beta) return alpha;

    const isPv = beta - alpha > 1;
    const originalAlpha = alpha;

    // 전치표
    let ttMove = 0;
    const useTT = this.options.ttBits > 0;
    const slot = hashLo & this.ttMask;
    if (useTT && this.ttMeta[slot] >= 0 && this.ttKey[slot] === hashHi) {
      ttMove = this.ttMove[slot];
      const meta = this.ttMeta[slot];
      if (meta >> 2 >= depth && !isPv) {
        const score = mateFromTT(this.ttScore[slot], ply);
        const flag = meta & 3;
        if (flag === FLAG_EXACT) return score;
        if (flag === FLAG_LOWER && score >= beta) return score;
        if (flag === FLAG_UPPER && score <= alpha) return score;
      }
    }

    const staticEval = inCheck ? -INF : this.evaluate();

    // 후퇴 가지치기: 이미 베타를 한참 넘는 얕은 가지는 그대로 컷
    if (
      this.options.reverseFutility &&
      !isPv &&
      !inCheck &&
      depth <= 4 &&
      beta < MATE - MAX_PLY &&
      beta > -MATE + MAX_PLY &&
      staticEval - RFP_MARGIN * depth >= beta
    )
      return staticEval - RFP_MARGIN * depth;

    // 널무브: 한 수 쉬어도 베타 이상이면 이 가지는 너무 좋아서 상대가 피할 것
    if (
      this.options.nullMove &&
      canNull &&
      !inCheck &&
      !isPv &&
      depth >= 3 &&
      staticEval >= beta &&
      this.hasHeavyPiece(side)
    ) {
      const pass = pos.passMove();
      pos.makeMove(pass);
      const reduction = this.options.nullAdaptive
        ? 2 + Math.min(3, depth >> 2)
        : depth >= 7
          ? 3
          : 2;
      const score = -this.search(
        depth - 1 - reduction,
        -beta,
        -beta + 1,
        ply + 1,
        false,
      );
      pos.unmakeMove(pass);
      if (this.stopped) return 0;
      if (score >= beta) return score >= MATE - MAX_PLY ? beta : score;
    }

    const moves = this.moves[ply];
    const count = generateMoves(pos, moves, false);
    this.scoreMoves(ply, count, ttMove);

    let best = -INF;
    let bestMove = 0;
    let legal = 0;
    let skipped = 0;
    let triedCount = 0;

    for (let i = 0; i < count; i++) {
      const m = this.pick(ply, i, count);
      const captured = moveCaptured(m);
      const quiet = captured === 0;

      // 얕은 깊이에서 점수가 알파에 한참 못 미치는 조용한 수는 건너뜀
      if (
        this.options.futility &&
        depth <= 2 &&
        quiet &&
        !inCheck &&
        legal > 0 &&
        !isPv &&
        staticEval + FUTILITY_MARGIN[depth] <= alpha
      ) {
        skipped++;
        continue;
      }

      // 순번이 한참 뒤인 조용한 수는 얕은 깊이에서 건너뜀
      if (
        this.options.lateMovePruning &&
        depth <= 3 &&
        quiet &&
        !inCheck &&
        !isPv &&
        legal >= LMP_LIMIT[depth] &&
        m !== this.killers[ply * 2] &&
        m !== this.killers[ply * 2 + 1]
      ) {
        skipped++;
        continue;
      }

      // 장군이 아니고 장이 움직이지 않으며 출발 · 도착 칸이 장과 같은 선(다리 칸 포함)이 아니면 장이 노출될 수 없음
      // (도착 칸도 봐야 함: 포의 받침이 새로 생기면 공격이 생김)
      const risky =
        !this.options.fastLegal ||
        inCheck ||
        (movePiece(m) & 7) === GENERAL ||
        KING_DANGER[pos.generals[side] * 90 + moveFrom(m)] === 1 ||
        KING_DANGER[pos.generals[side] * 90 + moveTo(m)] === 1;
      pos.makeMove(m);
      if (risky && pos.isAttacked(pos.generals[side], side ^ 1)) {
        pos.unmakeMove(m);
        continue;
      }
      legal++;
      this.lastMove[ply] = m;

      let score: number;
      let reduction = 0;
      if (
        this.options.lateMoveReduction &&
        depth >= 3 &&
        legal > 3 &&
        quiet &&
        !inCheck
      ) {
        if (this.options.lmrLog) {
          reduction = LMR_TABLE[Math.min(depth, 63)][Math.min(legal, 63)];
          if (isPv && reduction > 0) reduction--;
        } else {
          reduction = legal > 8 && depth >= 5 ? 2 : 1;
        }
        if (m === this.killers[ply * 2] || m === this.killers[ply * 2 + 1])
          reduction = 0;
      }

      if (legal === 1) {
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        score = -this.search(
          depth - 1 - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
          true,
        );
        if (score > alpha && reduction > 0)
          score = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && score < beta)
          score = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmakeMove(m);
      if (this.stopped) return 0;

      if (score > best) {
        best = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              this.history[side * 8100 + moveFrom(m) * 90 + moveTo(m)] +=
                depth * depth;
              if (this.options.counterMove && ply > 0) {
                const prev = this.lastMove[ply - 1];
                if (prev !== 0 && !isPass(prev))
                  this.counters[moveFrom(prev) * 90 + moveTo(prev)] = m;
              }
              if (this.options.historyMalus) {
                // 컷오프 전에 시도했지만 통하지 않은 조용한 수는 점수를 깎음
                const tried = this.triedQuiet[ply];
                for (let t = 0; t < triedCount; t++) {
                  const q = tried[t];
                  const idx = side * 8100 + moveFrom(q) * 90 + moveTo(q);
                  this.history[idx] = Math.max(
                    -50000,
                    this.history[idx] - depth * depth,
                  );
                }
              }
            }
            break;
          }
        }
      }
      if (quiet && triedCount < 64) this.triedQuiet[ply][triedCount++] = m;
    }

    // 한수쉼: 장군이 아니면 언제든 후보 수 (맨 마지막에 시도). 점수가 뒤진 채 쉬면 지므로 탐색이 알아서 피함
    if (!inCheck) {
      const pass = pos.passMove();
      pos.makeMove(pass);
      let score: number;
      if (this.options.passReduce && legal > 0) {
        // 한수쉼은 후순위 수처럼: 줄인 깊이 + 영창으로 먼저 보고, 좋아 보일 때만 제대로 다시 봄
        const reduction = depth >= 3 ? 1 : 0;
        score = -this.search(
          depth - 1 - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
          false,
        );
        if (score > alpha && reduction > 0 && !this.stopped)
          score = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, false);
        if (score > alpha && score < beta && !this.stopped)
          score = -this.search(depth - 1, -beta, -alpha, ply + 1, false);
      } else {
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, false);
      }
      pos.unmakeMove(pass);
      if (this.stopped) return 0;
      legal++;
      if (score > best) {
        best = score;
        bestMove = pass;
        if (score > alpha) alpha = score;
      }
    }

    if (legal === 0) {
      if (skipped > 0) return alpha; // 가지치기로 건너뛴 수가 있으면 외통으로 단정하지 않음
      if (inCheck) return -MATE + ply; // 외통: 둘 차례인 쪽이 짐
      return this.evaluate(); // 장군이 아니면 한수쉼이 있어서 여기에 오지 않음
    }

    if (useTT && !this.stopped) {
      const flag =
        best <= originalAlpha
          ? FLAG_UPPER
          : best >= beta
            ? FLAG_LOWER
            : FLAG_EXACT;
      this.ttKey[slot] = hashHi;
      this.ttMove[slot] = bestMove;
      this.ttScore[slot] = mateToTT(best, ply);
      this.ttMeta[slot] = (Math.max(depth, 0) << 2) | flag;
    }
    return best;
  }

  /** 정지 탐색: 잡기(장군이면 모든 응수)가 끝날 때까지 더 봐서 수평선 효과를 줄임 */
  private quiescence(alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline)
      this.stopped = true;
    if (this.stopped) return 0;
    const pos = this.pos;
    const terminal = this.terminalScore();
    if (terminal !== null) return terminal;
    if (ply >= MAX_PLY - 1) return this.evaluate();

    const side = pos.side;
    const inCheck = pos.isAttacked(pos.generals[side], side ^ 1);
    let best = -INF;
    if (!inCheck) {
      best = this.evaluate();
      if (best >= beta) return best;
      if (best > alpha) alpha = best;
    }

    const moves = this.moves[ply];
    const count = generateMoves(pos, moves, !inCheck);
    this.scoreMoves(ply, count, 0);
    let legal = 0;
    const standPat = best;

    for (let i = 0; i < count; i++) {
      const m = this.pick(ply, i, count);
      const captured = moveCaptured(m);
      // 델타 가지치기: 잡아도 알파에 못 미치는 수는 건너뜀
      if (
        !inCheck &&
        captured !== 0 &&
        standPat + KIND_VALUE[captured & 7] + 250 < alpha
      )
        continue;

      const risky =
        !this.options.fastLegal ||
        inCheck ||
        (movePiece(m) & 7) === GENERAL ||
        KING_DANGER[pos.generals[side] * 90 + moveFrom(m)] === 1 ||
        KING_DANGER[pos.generals[side] * 90 + moveTo(m)] === 1;
      pos.makeMove(m);
      if (risky && pos.isAttacked(pos.generals[side], side ^ 1)) {
        pos.unmakeMove(m);
        continue;
      }
      legal++;
      const score = -this.quiescence(-beta, -alpha, ply + 1);
      pos.unmakeMove(m);
      if (this.stopped) return 0;
      if (score > best) {
        best = score;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }
    if (inCheck && legal === 0) return -MATE + ply;
    return best;
  }
}
