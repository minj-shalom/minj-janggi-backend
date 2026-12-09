import {
  CANNON,
  CHARIOT,
  CHO,
  ELEPHANT,
  GENERAL,
  HAN,
  HAN_KOMI,
  HORSE,
  KIND_VALUE,
  LOW_SCORE_LIMIT,
  SOLDIER,
  SQUARES,
} from './constants.js';
import { PST } from './pst.js';
import {
  ELEPHANT_ATTACKERS,
  HORSE_ATTACKERS,
  RAYS,
  SOLDIER_ATTACKERS,
} from './tables.js';
import { ZHI, ZLO, ZPASS_HI, ZPASS_LO, ZSIDE_HI, ZSIDE_LO } from './zobrist.js';

/**
 * 수 = from(7비트) | to(7비트) << 7 | 잡은 기물(4비트) << 14 | 움직인 기물(4비트) << 18.
 * from 과 to 가 같으면 "한수쉼"(패스)이에요.
 */
export const moveFrom = (m: number): number => m & 127;
export const moveTo = (m: number): number => (m >> 7) & 127;
export const moveCaptured = (m: number): number => (m >> 14) & 15;
export const movePiece = (m: number): number => (m >> 18) & 15;
export const isPass = (m: number): boolean => (m & 127) === ((m >> 7) & 127);
export const encodeMove = (
  from: number,
  to: number,
  captured: number,
  piece: number,
): number => from | (to << 7) | (captured << 14) | (piece << 18);

/** 국면: 보드, 둘 차례, 장의 위치, 해시, 위치 점수. makeMove / unmakeMove 로 되돌릴 수 있어요. */
export class Position {
  readonly board = new Int8Array(SQUARES);
  side = CHO;
  /** 각 진영 장의 칸 */
  readonly generals = new Int8Array(2).fill(-1);
  hashLo = 0;
  hashHi = 0;
  /** 위치 점수표 (기본은 PST. 최상은 자기 대전 데이터로 튜닝한 표를 씀) */
  pst: Int16Array = PST;
  /** 초 기준 위치 점수 (초 기물 점수 합 - 한 기물 점수 합) */
  score = 0;
  /** 직전 수가 한수쉼이었는지 (점수가 뒤진 쪽이 쉬면 패배하는 규칙 판정에 씀) */
  lastPassed = false;
  /** 지금까지 둔 수(한수쉼 포함). 한 대국은 GAME_MOVE_LIMIT 수까지 */
  plyCount = 0;
  /**
   * 10점 이하 규칙의 진행 단계. 기물을 잡아 어느 한 쪽이 10점 이하가 되어도 바로 끝내지 않고 한 번씩 더 둬요.
   * 0 = 해당 없음 · 1 = 10점 이하가 된 쪽이 한 수 더 둘 차례 ·
   * 2 = 그 수가 기물을 잡아서 상대가 한 수 더 둘 차례 · 3 = 더 둘 수가 끝나서 점수로 승부를 가름
   */
  lowStage = 0;
  /** 각 진영의 남은 기물 점수 합 (덤 제외, 100 배 한 값) */
  readonly points = new Int16Array(2);
  private readonly passStack = new Uint8Array(4096);
  private readonly lowStack = new Uint8Array(4096);
  private stackTop = 0;
  /** 지금까지 나온 국면의 해시 (맨 끝이 현재 국면). 같은 국면 반복 제한에 씀 */
  private readonly histLo = new Int32Array(4096);
  private readonly histHi = new Int32Array(4096);
  /** histMove[i] 는 i 번째 국면을 만든 수의 from | to << 7 (맨 처음 국면은 0). 왕복수 제한에 씀 */
  private readonly histMove = new Int32Array(4096);
  private histTop = 0;

  /** 점수(덤 포함, 100 배 한 값): 초 = 남은 기물 합, 한 = 남은 기물 합 + 1.5 */
  total(side: number): number {
    return this.points[side] + (side === HAN ? HAN_KOMI : 0);
  }

  static fromBoard(
    board: ArrayLike<number>,
    side: number,
    lastPassed = false,
    plyCount = 0,
    pst: Int16Array = PST,
    lowStage?: number,
  ): Position {
    const pos = new Position();
    pos.pst = pst;
    pos.side = side;
    pos.lastPassed = lastPassed;
    pos.plyCount = plyCount;
    if (lastPassed) {
      pos.hashLo ^= ZPASS_LO;
      pos.hashHi ^= ZPASS_HI;
    }
    for (let sq = 0; sq < SQUARES; sq++) {
      const piece = board[sq];
      pos.board[sq] = piece;
      if (piece === 0) continue;
      const owner = piece >> 3;
      pos.points[owner] += KIND_VALUE[piece & 7];
      if ((piece & 7) === GENERAL) pos.generals[owner] = sq;
      pos.hashLo ^= ZLO[piece * SQUARES + sq];
      pos.hashHi ^= ZHI[piece * SQUARES + sq];
      pos.score +=
        owner === CHO ? pst[piece * SQUARES + sq] : -pst[piece * SQUARES + sq];
    }
    if (side === HAN) {
      pos.hashLo ^= ZSIDE_LO;
      pos.hashHi ^= ZSIDE_HI;
    }
    // 단계를 모르는 국면(보드만 받은 경우)이 이미 10점 이하라면 예전처럼 끝난 것으로 봐요
    pos.lowStage =
      lowStage ??
      (pos.total(CHO) <= LOW_SCORE_LIMIT || pos.total(HAN) <= LOW_SCORE_LIMIT
        ? 3
        : 0);
    pos.histLo[0] = pos.hashLo;
    pos.histHi[0] = pos.hashHi;
    pos.histTop = 1;
    return pos;
  }

  clone(): Position {
    const copy = Position.fromBoard(
      this.board,
      this.side,
      this.lastPassed,
      this.plyCount,
      this.pst,
      this.lowStage,
    );
    copy.histLo.set(this.histLo.subarray(0, this.histTop));
    copy.histHi.set(this.histHi.subarray(0, this.histTop));
    copy.histMove.set(this.histMove.subarray(0, this.histTop));
    copy.histTop = this.histTop;
    return copy;
  }

  /** 지금까지의 국면 기록(현재 국면 포함)을 [lo, hi, 수, lo, hi, 수, ...] 로 (워커로 넘길 때 씀) */
  exportHistory(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.histTop; i++)
      out.push(this.histLo[i], this.histHi[i], this.histMove[i]);
    return out;
  }

  /** exportHistory 로 내보낸 기록을 이어받음 (맨 끝 국면의 해시는 지금 국면의 것을 씀) */
  importHistory(entries: ArrayLike<number>): void {
    const n = entries.length / 3;
    for (let i = 0; i < n; i++) {
      this.histLo[i] = entries[3 * i];
      this.histHi[i] = entries[3 * i + 1];
      this.histMove[i] = entries[3 * i + 2];
    }
    this.histLo[n - 1] = this.hashLo;
    this.histHi[n - 1] = this.hashHi;
    this.histTop = n;
  }

  /**
   * 둘 차례인 쪽이 m 을 두면 한 기물이 두 칸을 왕복해서 같은 칸에 세 번째로 들어가는지.
   * 자기 수만 이어서 보면 (→가), 가→나, 나→가, 가→나, 나→가(m). 상대가 무엇을 두었는지는 보지 않고,
   * 중간에 다른 기물을 두거나 한수쉼을 하면 처음부터 다시 셈.
   */
  isThirdShuttle(m: number): boolean {
    const from = m & 127;
    const to = (m >> 7) & 127;
    // 자기의 네 수 전까지 기록이 있어야 함 (histMove[0] 은 수가 아님)
    const first = this.histTop - 8;
    if (from === to || first < 1) return false;
    const forth = from | (to << 7);
    const back = to | (from << 7);
    const arrival = this.histMove[first];
    const arrivalFrom = arrival & 127;
    return (
      this.histMove[this.histTop - 2] === back &&
      this.histMove[this.histTop - 4] === forth &&
      this.histMove[this.histTop - 6] === back &&
      arrival >> 7 === to &&
      arrivalFrom !== to
    );
  }

  /** 현재 국면이 지금까지(이번 포함) 몇 번 나왔는지 */
  repetitionCount(): number {
    let count = 0;
    for (let i = 0; i < this.histTop; i++) {
      if (this.histLo[i] === this.hashLo && this.histHi[i] === this.hashHi)
        count++;
    }
    return count;
  }

  /** 한수쉼 수 (장의 칸에서 제자리) */
  passMove(): number {
    const g = this.generals[this.side];
    return encodeMove(g, g, 0, GENERAL | (this.side << 3));
  }

  makeMove(m: number): void {
    const from = m & 127;
    const to = (m >> 7) & 127;
    this.passStack[this.stackTop] = this.lastPassed ? 1 : 0;
    this.lowStack[this.stackTop++] = this.lowStage;
    this.plyCount++;
    const nowPass = from === to;
    if (this.lastPassed !== nowPass) {
      this.hashLo ^= ZPASS_LO;
      this.hashHi ^= ZPASS_HI;
      this.lastPassed = nowPass;
    }
    if (nowPass) {
      this.side ^= 1;
      this.hashLo ^= ZSIDE_LO;
      this.hashHi ^= ZSIDE_HI;
      this.advanceLowStage(false);
      this.pushHistory(from, to);
      return;
    }
    const cap = (m >> 14) & 15;
    const piece = (m >> 18) & 15;
    const board = this.board;
    board[from] = 0;
    board[to] = piece;
    const a = piece * SQUARES;
    this.hashLo ^= ZLO[a + from] ^ ZLO[a + to] ^ ZSIDE_LO;
    this.hashHi ^= ZHI[a + from] ^ ZHI[a + to] ^ ZSIDE_HI;
    const pst = this.pst;
    let delta = pst[a + to] - pst[a + from];
    if ((piece & 7) === GENERAL) this.generals[this.side] = to;
    if (cap !== 0) {
      const c = cap * SQUARES + to;
      this.hashLo ^= ZLO[c];
      this.hashHi ^= ZHI[c];
      delta += pst[c];
      this.points[cap >> 3] -= KIND_VALUE[cap & 7];
    }
    this.score += this.side === CHO ? delta : -delta;
    this.side ^= 1;
    this.advanceLowStage(cap !== 0);
    this.pushHistory(from, to);
  }

  /** 수를 둔 뒤 10점 이하 규칙의 단계를 넘겨요 (captured: 그 수가 기물을 잡았는지) */
  private advanceLowStage(captured: boolean): void {
    switch (this.lowStage) {
      case 0:
        if (
          captured &&
          (this.total(CHO) <= LOW_SCORE_LIMIT ||
            this.total(HAN) <= LOW_SCORE_LIMIT)
        )
          this.lowStage = 1;
        break;
      case 1:
        // 10점 이하가 된 쪽이 한 수 더 뒀어요: 상대의 기물을 잡았다면 상대도 한 수 더 둬요
        this.lowStage = captured ? 2 : 3;
        break;
      case 2:
        this.lowStage = 3;
        break;
    }
  }

  private pushHistory(from: number, to: number): void {
    this.histMove[this.histTop] = from | (to << 7);
    this.histLo[this.histTop] = this.hashLo;
    this.histHi[this.histTop] = this.hashHi;
    this.histTop++;
  }

  unmakeMove(m: number): void {
    const from = m & 127;
    const to = (m >> 7) & 127;
    const was = this.passStack[--this.stackTop] === 1;
    this.lowStage = this.lowStack[this.stackTop];
    this.histTop--;
    this.plyCount--;
    if (this.lastPassed !== was) {
      this.hashLo ^= ZPASS_LO;
      this.hashHi ^= ZPASS_HI;
      this.lastPassed = was;
    }
    if (from === to) {
      this.side ^= 1;
      this.hashLo ^= ZSIDE_LO;
      this.hashHi ^= ZSIDE_HI;
      return;
    }
    const cap = (m >> 14) & 15;
    const piece = (m >> 18) & 15;
    const board = this.board;
    this.side ^= 1;
    board[from] = piece;
    board[to] = cap;
    const a = piece * SQUARES;
    this.hashLo ^= ZLO[a + from] ^ ZLO[a + to] ^ ZSIDE_LO;
    this.hashHi ^= ZHI[a + from] ^ ZHI[a + to] ^ ZSIDE_HI;
    const pst = this.pst;
    let delta = pst[a + to] - pst[a + from];
    if ((piece & 7) === GENERAL) this.generals[this.side] = from;
    if (cap !== 0) {
      const c = cap * SQUARES + to;
      this.hashLo ^= ZLO[c];
      this.hashHi ^= ZHI[c];
      delta += pst[c];
      this.points[cap >> 3] += KIND_VALUE[cap & 7];
    }
    this.score -= this.side === CHO ? delta : -delta;
  }

  /** 칸 sq 가 by 진영의 기물에게 공격받는지 (장군 판정용: sq 는 보통 상대 장의 칸) */
  isAttacked(sq: number, by: number): boolean {
    const board = this.board;
    const enemyChariot = CHARIOT | (by << 3);
    const enemyCannon = CANNON | (by << 3);

    // 차: 같은 줄에서 가장 가까운 기물이 차. 포: 가장 가까운 기물(받침, 포 아님) 너머 첫 기물이 포
    const rays = RAYS[sq];
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i];
      const len = ray.length;
      let j = 0;
      while (j < len && board[ray[j]] === 0) j++;
      if (j >= len) continue;
      const first = board[ray[j]];
      if (first === enemyChariot) return true;
      if ((first & 7) === CANNON) continue; // 포는 포를 받침으로 넘을 수 없음
      for (j++; j < len; j++) {
        const piece = board[ray[j]];
        if (piece === 0) continue;
        if (piece === enemyCannon) return true;
        break;
      }
    }

    // 마
    const enemyHorse = HORSE | (by << 3);
    const horses = HORSE_ATTACKERS[sq];
    for (let i = 0; i < horses.length; i += 2) {
      if (board[horses[i]] === enemyHorse && board[horses[i + 1]] === 0)
        return true;
    }

    // 상
    const enemyElephant = ELEPHANT | (by << 3);
    const elephants = ELEPHANT_ATTACKERS[sq];
    for (let i = 0; i < elephants.length; i += 3) {
      if (
        board[elephants[i]] === enemyElephant &&
        board[elephants[i + 1]] === 0 &&
        board[elephants[i + 2]] === 0
      ) {
        return true;
      }
    }

    // 졸 · 병
    const enemySoldier = SOLDIER | (by << 3);
    const soldiers = SOLDIER_ATTACKERS[by][sq];
    for (let i = 0; i < soldiers.length; i++) {
      if (board[soldiers[i]] === enemySoldier) return true;
    }
    return false;
  }

  /** side 의 장이 장군(공격받는 상태)인지 */
  inCheck(side: number = this.side): boolean {
    const g = this.generals[side];
    return g >= 0 && this.isAttacked(g, side ^ 1);
  }
}
