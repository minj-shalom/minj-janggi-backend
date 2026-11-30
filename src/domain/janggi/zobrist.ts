import { SQUARES } from './constants.js';

/** 위치 해시용 난수표 (고정 시드라서 항상 같은 값). 해시는 32비트 두 개(lo · hi)로 나눠 들고 있어요. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) | 0;
  };
}

const rand = mulberry32(0x6a616e67);

/** ZLO[기물 * 90 + 칸], ZHI[...] */
export const ZLO = new Int32Array(16 * SQUARES);
export const ZHI = new Int32Array(16 * SQUARES);
for (let i = 0; i < ZLO.length; i++) {
  ZLO[i] = rand();
  ZHI[i] = rand();
}
/** 둘 차례가 한일 때 섞는 값 */
export const ZSIDE_LO = rand();
export const ZSIDE_HI = rand();
/** 직전 수가 한수쉼일 때 섞는 값 (한수쉼 직후에는 연속 한수쉼을 못 해서 같은 보드라도 다른 국면) */
export const ZPASS_LO = rand();
export const ZPASS_HI = rand();
