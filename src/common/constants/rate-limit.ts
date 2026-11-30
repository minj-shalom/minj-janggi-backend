/**
 * 요청 제한(rate limit) 기준 - IP 단위로 집계합니다.
 * 한도를 넘으면 429 와 Retry-After 헤더를 응답하고, 같은 시간 동안 차단 상태를 유지합니다.
 */
export const RATE_LIMIT = {
  /** 기본: 1분에 300회 */
  DEFAULT: { limit: 300, ttl: 60_000, blockDuration: 60_000 },
  /** 짧은 시간에 몰리는 반복 요청(스크립트 · 무한 루프) 차단: 1초에 30회 */
  BURST: { limit: 30, ttl: 1_000, blockDuration: 10_000 },
  /** 게스트 만들기: IP 당 1분에 10회 (계정 남발 방지) */
  GUEST_CREATE: { limit: 10, ttl: 60_000 },
  /**
   * 엔진 수 계산: IP 당 1분에 120회.
   * 입문 · 초급은 바로 응답해서 빠르게 두면 분당 수십 번 부르므로 너무 낮게 잡으면 정상 대국이 막혀요.
   * 상급처럼 CPU 를 오래 쓰는 요청은 워커 풀 · 대기열 상한(초과 시 503)이 서버를 지켜요.
   */
  ENGINE: { limit: 120, ttl: 60_000 },
} as const;
