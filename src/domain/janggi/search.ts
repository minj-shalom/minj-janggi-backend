import {
  CANNON,
  CHARIOT,
  CHO,
  GAME_MOVE_LIMIT,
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
  moveCaptured,
  moveFrom,
  movePiece,
  moveTo,
  type Position,
} from './position.js';
import { legalMoves } from './rules.js';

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
/** 점수로 승부가 나는 국면(200수 · 10점 이하 · 한수쉼 패배)의 점수 크기. 외통(±30000)보다는 작음 */
const SCORE_WIN = 29000;

const FLAG_EXACT = 0;
const FLAG_LOWER = 1;
const FLAG_UPPER = 2;

const FUTILITY_MARGIN = [0, 350, 700];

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
    this.pos = position.clone();
    this.nodes = 0;
    this.stopped = false;
    this.deadline = started + this.options.timeMs;
    this.killers.fill(0);
    this.history.fill(0);
    if (this.options.ttBits > 0) this.ttMeta.fill(-1);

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
        if (this.stopped) break;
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
      // 다음 깊이는 보통 3 배쯤 걸리므로 시간이 절반 가까이 지났으면 멈춤
      if (Date.now() - started > this.options.timeMs * 0.45) break;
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
    return (pos.side === CHO ? pos.score : -pos.score) + TEMPO;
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
    for (let i = 0; i < count; i++) {
      const m = moves[i];
      const cap = moveCaptured(m);
      if (m === ttMove) scores[i] = 1e8;
      else if (cap !== 0)
        scores[i] =
          1e6 + ORDER_VALUE[cap & 7] * 10 - KIND_VALUE[movePiece(m) & 7] / 10;
      else if (m === k1) scores[i] = 9e5;
      else if (m === k2) scores[i] = 8e5;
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
      if (this.pathLo[i] === hashLo && this.pathHi[i] === hashHi) return 0;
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
      const reduction = depth >= 7 ? 3 : 2;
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

      pos.makeMove(m);
      if (pos.isAttacked(pos.generals[side], side ^ 1)) {
        pos.unmakeMove(m);
        continue;
      }
      legal++;

      let score: number;
      let reduction = 0;
      if (
        this.options.lateMoveReduction &&
        depth >= 3 &&
        legal > 3 &&
        quiet &&
        !inCheck
      ) {
        reduction = legal > 8 && depth >= 5 ? 2 : 1;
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
            }
            break;
          }
        }
      }
    }

    // 한수쉼: 장군이 아니면 언제든 후보 수 (맨 마지막에 시도). 점수가 뒤진 채 쉬면 지므로 탐색이 알아서 피함
    if (!inCheck) {
      const pass = pos.passMove();
      pos.makeMove(pass);
      const score = -this.search(depth - 1, -beta, -alpha, ply + 1, false);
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

      pos.makeMove(m);
      if (pos.isAttacked(pos.generals[side], side ^ 1)) {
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
