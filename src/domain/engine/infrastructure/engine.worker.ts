import { parentPort } from 'node:worker_threads';
import {
  chooseMove,
  Position,
  type SearchOptions,
} from '../../janggi/index.js';

/** 엔진 탐색을 메인 스레드와 따로 돌리는 워커 (탐색은 수 초 동안 CPU 를 씁니다) */
interface WorkerRequest {
  board: number[];
  side: number;
  lastPassed: boolean;
  plyCount: number;
  /** 앞서 나온 국면의 해시 (같은 국면 반복 제한) */
  history: number[];
  options: SearchOptions;
}

parentPort!.on('message', (request: WorkerRequest) => {
  try {
    const position = Position.fromBoard(
      Int8Array.from(request.board),
      request.side,
      request.lastPassed,
      request.plyCount,
    );
    position.importHistory(request.history);
    parentPort!.postMessage({
      ok: true,
      result: chooseMove(position, request.options),
    });
  } catch (error) {
    parentPort!.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
