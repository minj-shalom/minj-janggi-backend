import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Level } from '../../reference/domain/level.entity.js';
import { EnginePoolService } from '../infrastructure/engine-pool.service.js';
import {
  gameEnd,
  indexToSide,
  isPass,
  legalMoves,
  moveFrom,
  moveToJson,
  positionFromHistory,
  positionFromJson,
  resolveOptions,
  validatePosition,
  squareOf,
  type BoardJson,
  type LevelCode,
  type MoveJson,
  type PointJson,
  type Position,
  type SearchOptions,
} from '../../janggi/index.js';
import type { SideName } from '../../janggi/index.js';
import { BusinessException } from '../../../common/exceptions/exception/business.exception.js';
import { GameExceptionCode } from '../../../common/exceptions/error-codes/game.exception.codes.js';

interface MoveHistory {
  initialBoard: BoardJson;
  moves: Pick<MoveJson, 'from' | 'to'>[];
}

/** 난이도 설정을 DB 에서 다시 읽는 간격 */
const OPTIONS_CACHE_MS = 60_000;

@Injectable()
export class EngineService {
  private readonly logger = new Logger(EngineService.name);
  private readonly optionsCache = new Map<
    LevelCode,
    { options: SearchOptions; at: number }
  >();

  constructor(
    private readonly em: EntityManager,
    private readonly pool: EnginePoolService,
  ) {}

  /** 난이도별 탐색 설정: 코드의 기본값 위에 DB(level.engine_options)의 값을 덮어 씁니다. */
  async getOptions(level: LevelCode): Promise<SearchOptions> {
    const cached = this.optionsCache.get(level);
    if (cached && Date.now() - cached.at < OPTIONS_CACHE_MS)
      return cached.options;
    const row = await this.em.findOne(Level, {
      code: level.toUpperCase(),
      deleted_at: null,
    });
    if (!row)
      throw new BusinessException(
        GameExceptionCode.REFERENCE_NOT_FOUND,
        `등록되지 않은 난이도입니다: ${level}`,
      );
    const options = resolveOptions(level, row.engine_options);
    this.optionsCache.set(level, { options, at: Date.now() });
    return options;
  }

  /** 국면에서 난이도에 맞는 다음 수를 계산합니다. (장기 규칙대로 합법인 수만 돌려줌) */
  async bestMove(
    board: BoardJson,
    turn: SideName,
    level: LevelCode,
    lastMovePassed = false,
    moveCount = 0,
    history?: MoveHistory,
  ) {
    this.assertValidPosition(board, turn);
    const options = await this.getOptions(level);
    const position = this.buildPosition(
      board,
      turn,
      lastMovePassed,
      moveCount,
      history,
    );
    if (gameEnd(position))
      throw new BusinessException(
        GameExceptionCode.NO_LEGAL_MOVE,
        '이미 끝난 국면입니다.',
      );
    const result = await this.pool.search(position, options);
    if (result.move === 0)
      throw new BusinessException(GameExceptionCode.NO_LEGAL_MOVE);
    // 대국 분석용: 수마다 엔진 점수(둘 차례 기준 cp) · 깊이 · 시간을 남김
    this.logger.log(
      `bestMove level=${level} side=${turn} ply=${moveCount} move=${this.describeMove(result.move)} score=${result.score} depth=${result.depth} nodes=${result.nodes} elapsedMs=${result.elapsedMs}`,
    );
    return {
      move: moveToJson(result.move),
      pass: isPass(result.move),
      score: result.score,
      depth: result.depth,
      nodes: result.nodes,
      elapsedMs: result.elapsedMs,
    };
  }

  private describeMove(move: number): string {
    const { from, to } = moveToJson(move);
    return `${from.file},${from.rank}->${to.file},${to.rank}`;
  }

  /** 둘 차례인 쪽의 합법 수. from 을 주면 그 칸의 기물이 갈 수 있는 칸만 (이동 힌트용) */
  getLegalMoves(
    board: BoardJson,
    turn: SideName,
    from?: PointJson,
    lastMovePassed = false,
    moveCount = 0,
    history?: MoveHistory,
  ) {
    this.assertValidPosition(board, turn);
    const position = this.buildPosition(
      board,
      turn,
      lastMovePassed,
      moveCount,
      history,
    );
    const fromSquare = from ? squareOf(from.file, from.rank) : null;
    const moves = legalMoves(position)
      .filter((m) => fromSquare === null || moveFrom(m) === fromSquare)
      .map((m) => ({ ...moveToJson(m), pass: isPass(m) }));
    const end = gameEnd(position);
    return {
      turn,
      inCheck: position.inCheck(),
      moveCount,
      // 점수: 처음 초 72점 · 한 73.5점(덤 1.5)에서 기물을 잃을 때마다 깎임
      scores: { cho: position.total(0) / 100, han: position.total(1) / 100 },
      // 끝난 국면이면 승자와 이유 (무승부는 없음), 끝나지 않았으면 null
      end: end
        ? {
            winner: indexToSide(end.winner),
            reason: end.reason,
            detail: end.detail,
          }
        : null,
      moves: end ? [] : moves,
    };
  }

  /** 수순이 있으면 국면 기록까지 담아서(반복 수 · 왕복수 제한), 없거나 맞지 않으면 보드만으로 만듭니다. */
  private buildPosition(
    board: BoardJson,
    turn: SideName,
    lastMovePassed: boolean,
    moveCount: number,
    history?: MoveHistory,
  ): Position {
    const replayed = history
      ? positionFromHistory(board, turn, history.initialBoard, history.moves)
      : null;
    return (
      replayed ?? positionFromJson(board, turn, lastMovePassed, moveCount)
    );
  }

  private assertValidPosition(board: BoardJson, turn: SideName): void {
    const problem = validatePosition(board, turn);
    if (problem)
      throw new BusinessException(GameExceptionCode.INVALID_POSITION, problem);
  }
}
