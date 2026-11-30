import {
  CANNON,
  CHARIOT,
  ELEPHANT,
  GENERAL,
  GUARD,
  HORSE,
  SOLDIER,
  SQUARES,
} from './constants.js';
import type { Position } from './position.js';
import {
  ELEPHANT_MOVES,
  HORSE_MOVES,
  PALACE_STEPS,
  RAYS,
  SOLDIER_STEPS,
} from './tables.js';

/**
 * 기물별 이동 규칙대로 둘 수 있는 모든 수를 만들어요 (자기 장이 장군에 걸리는지는 확인하지 않음).
 * capturesOnly 가 true 면 기물을 잡는 수만 만들어요.
 * 반환값은 out 에 채운 수의 개수.
 */
export function generateMoves(
  pos: Position,
  out: Int32Array,
  capturesOnly: boolean,
): number {
  const board = pos.board;
  const side = pos.side;
  let n = 0;

  for (let sq = 0; sq < SQUARES; sq++) {
    const piece = board[sq];
    if (piece === 0 || piece >> 3 !== side) continue;
    const base = (piece << 18) | sq;

    switch (piece & 7) {
      case GENERAL:
      case GUARD: {
        const steps = PALACE_STEPS[sq];
        for (let i = 0; i < steps.length; i++) {
          const to = steps[i];
          const target = board[to];
          if (target !== 0 && target >> 3 === side) continue;
          if (capturesOnly && target === 0) continue;
          out[n++] = base | (to << 7) | (target << 14);
        }
        break;
      }
      case CHARIOT: {
        const rays = RAYS[sq];
        for (let r = 0; r < rays.length; r++) {
          const ray = rays[r];
          for (let j = 0; j < ray.length; j++) {
            const to = ray[j];
            const target = board[to];
            if (target === 0) {
              if (!capturesOnly) out[n++] = base | (to << 7);
            } else {
              if (target >> 3 !== side)
                out[n++] = base | (to << 7) | (target << 14);
              break;
            }
          }
        }
        break;
      }
      case CANNON: {
        const rays = RAYS[sq];
        for (let r = 0; r < rays.length; r++) {
          const ray = rays[r];
          const len = ray.length;
          let j = 0;
          while (j < len && board[ray[j]] === 0) j++;
          if (j >= len || (board[ray[j]] & 7) === CANNON) continue; // 받침이 없거나 포이면 못 넘음
          for (j++; j < len; j++) {
            const to = ray[j];
            const target = board[to];
            if (target === 0) {
              if (!capturesOnly) out[n++] = base | (to << 7);
            } else {
              if (target >> 3 !== side && (target & 7) !== CANNON)
                out[n++] = base | (to << 7) | (target << 14);
              break;
            }
          }
        }
        break;
      }
      case HORSE: {
        const moves = HORSE_MOVES[sq];
        for (let i = 0; i < moves.length; i += 2) {
          if (board[moves[i]] !== 0) continue; // 다리가 막힘
          const to = moves[i + 1];
          const target = board[to];
          if (target !== 0 && target >> 3 === side) continue;
          if (capturesOnly && target === 0) continue;
          out[n++] = base | (to << 7) | (target << 14);
        }
        break;
      }
      case ELEPHANT: {
        const moves = ELEPHANT_MOVES[sq];
        for (let i = 0; i < moves.length; i += 3) {
          if (board[moves[i]] !== 0 || board[moves[i + 1]] !== 0) continue; // 지나는 길이 막힘
          const to = moves[i + 2];
          const target = board[to];
          if (target !== 0 && target >> 3 === side) continue;
          if (capturesOnly && target === 0) continue;
          out[n++] = base | (to << 7) | (target << 14);
        }
        break;
      }
      case SOLDIER: {
        const steps = SOLDIER_STEPS[side][sq];
        for (let i = 0; i < steps.length; i++) {
          const to = steps[i];
          const target = board[to];
          if (target !== 0 && target >> 3 === side) continue;
          if (capturesOnly && target === 0) continue;
          out[n++] = base | (to << 7) | (target << 14);
        }
        break;
      }
    }
  }
  return n;
}
