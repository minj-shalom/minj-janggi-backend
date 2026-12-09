import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  chooseMove,
  type Position,
  type SearchOptions,
  type SearchResult,
} from '../../janggi/index.js';
import { BusinessException } from '../../../common/exceptions/exception/business.exception.js';
import { GameExceptionCode } from '../../../common/exceptions/error-codes/game.exception.codes.js';

/** 기다릴 수 있는 요청 수 (넘으면 503 - 엔진이 밀리는 것을 막음) */
const MAX_QUEUE = 8;
/** 탐색 시간 상한을 넘겨도 응답이 없을 때 더 기다려주는 여유 */
const WATCHDOG_GRACE_MS = 5000;

interface Task {
  position: Position;
  options: SearchOptions;
  resolve: (result: SearchResult) => void;
  reject: (error: Error) => void;
}

interface Slot {
  worker: Worker;
  task?: Task;
  timer?: NodeJS.Timeout;
}

/**
 * 엔진 탐색용 워커 풀.
 * - 컴파일된 워커 파일(engine.worker.js)이 있으면 worker_threads 로 돌려 API 가 멈추지 않게 하고,
 *   없으면(테스트처럼 TypeScript 를 바로 실행할 때) 같은 스레드에서 실행합니다.
 * - 워커 수는 ENGINE_WORKERS 환경 변수(기본: CPU 개수 - 1, 최소 1 · 최대 8).
 */
@Injectable()
export class EnginePoolService implements OnModuleDestroy {
  private readonly workerUrl = new URL('./engine.worker.js', import.meta.url);
  private readonly useWorkers = existsSync(fileURLToPath(this.workerUrl));
  private readonly size = Math.min(
    8,
    Math.max(1, Number(process.env.ENGINE_WORKERS) || cpus().length - 1),
  );
  private readonly slots: Slot[] = [];
  private readonly queue: Task[] = [];

  search(position: Position, options: SearchOptions): Promise<SearchResult> {
    if (!this.useWorkers) return Promise.resolve(chooseMove(position, options));
    if (this.queue.length >= MAX_QUEUE)
      throw new BusinessException(GameExceptionCode.ENGINE_BUSY);
    return new Promise((resolve, reject) => {
      this.queue.push({ position, options, resolve, reject });
      this.dispatch();
    });
  }

  async onModuleDestroy(): Promise<void> {
    for (const slot of this.slots) {
      if (slot.timer) clearTimeout(slot.timer);
      slot.task?.reject(new Error('서버가 종료되는 중입니다.'));
      await slot.worker.terminate();
    }
    this.slots.length = 0;
  }

  private dispatch(): void {
    while (this.queue.length > 0) {
      const slot =
        this.slots.find((s) => !s.task) ??
        (this.slots.length < this.size ? this.spawn() : undefined);
      if (!slot) return;
      const task = this.queue.shift()!;
      slot.task = task;
      slot.timer = setTimeout(
        () => this.restart(slot, new Error('엔진 응답 시간이 초과되었습니다.')),
        task.options.timeMs + WATCHDOG_GRACE_MS,
      );
      slot.worker.postMessage({
        board: Array.from(task.position.board),
        side: task.position.side,
        lastPassed: task.position.lastPassed,
        plyCount: task.position.plyCount,
        lowStage: task.position.lowStage,
        history: task.position.exportHistory(),
        options: task.options,
      });
    }
  }

  private spawn(): Slot {
    const slot: Slot = { worker: new Worker(this.workerUrl) };
    this.attach(slot);
    this.slots.push(slot);
    return slot;
  }

  private attach(slot: Slot): void {
    slot.worker.on(
      'message',
      (message: { ok: boolean; result?: SearchResult; error?: string }) => {
        const task = slot.task;
        if (!task) return;
        this.release(slot);
        if (message.ok && message.result) task.resolve(message.result);
        else task.reject(new Error(message.error ?? '엔진 오류'));
        this.dispatch();
      },
    );
    slot.worker.on('error', (error) => this.restart(slot, error));
  }

  private release(slot: Slot): void {
    if (slot.timer) clearTimeout(slot.timer);
    slot.timer = undefined;
    slot.task = undefined;
  }

  /** 응답이 없거나 죽은 워커를 새로 띄우고, 하던 요청은 실패 처리 */
  private restart(slot: Slot, reason: Error): void {
    const task = slot.task;
    this.release(slot);
    void slot.worker.terminate();
    slot.worker = new Worker(this.workerUrl);
    this.attach(slot);
    task?.reject(reason);
    this.dispatch();
  }
}
