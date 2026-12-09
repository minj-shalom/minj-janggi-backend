import { isBoardShape } from '../../../common/validators/janggi-board.validator.js';
import {
  Position,
  boardFromJson,
  boardToJson,
  createInitialBoard,
  findLegalMove,
  gameEnd,
  indexToSide,
  kindOf,
  positionFromJson,
  sideOf,
  squareOf,
  validatePosition,
  KIND_NAMES,
  type BoardJson,
  type EndDetail,
  type EndReason,
  type PieceJson,
  type SideName,
} from '../../janggi/index.js';
import { BusinessException } from '../../../common/exceptions/exception/business.exception.js';
import { GameExceptionCode } from '../../../common/exceptions/error-codes/game.exception.codes.js';
import type { SaveGameDto } from '../presentation/dto/request-dtos/game.request.dto.js';

/** 규칙으로 이미 끝난 국면의 결과 */
export interface ReplayEnd {
  winner: SideName;
  reason: EndReason;
  detail: EndDetail;
}

/** 수순을 처음부터 장기 규칙대로 재생한 결과 */
export interface ReplayResult {
  board: BoardJson;
  turn: SideName;
  /** 외통 · 점수 승부 · 한수쉼 패배로 이미 끝난 국면이면 그 결과, 아니면 null */
  end: ReplayEnd | null;
}

const invalid = (message: string): never => {
  throw new BusinessException(GameExceptionCode.INVALID_GAME, message);
};

const samePiece = (
  a: PieceJson | null | undefined,
  b: PieceJson | null | undefined,
) =>
  (a ?? null) === (b ?? null) ||
  (!!a && !!b && a.side === b.side && a.kind === b.kind);

/** 키 순서 같은 표현 차이는 무시하고 보드의 내용만 비교하도록 한 번 정규화 */
const canonical = (board: BoardJson): string =>
  JSON.stringify(boardToJson(boardFromJson(board)));

/**
 * 보낸 대국이 장기 규칙에 맞는지 서버가 직접 확인합니다.
 * - 처음 보드는 상차림으로 만들어지는 보드와 같아야 함
 * - 모든 수는 그 국면에서 합법이어야 하고(한수쉼은 장군이 아닐 때만), 기물 · 잡은 기물이 실제와 같아야 함
 * - 현재 보드 · 둘 차례는 수순을 재생한 결과와 같아야 함
 * - 이미 끝난 국면(외통 · 10점 이하 · 200수 · 점수가 뒤진 채 한수쉼)에는 수를 더 둘 수 없음 (빅장은 끝나지 않음)
 */
export function replayGame(dto: SaveGameDto): ReplayResult {
  if (!isBoardShape(dto.initialBoard) || !isBoardShape(dto.board))
    invalid('보드 모양이 올바르지 않습니다.');

  // 처음 보드
  const expectedInitial = canonical(
    boardToJson(createInitialBoard(dto.setups.cho, dto.setups.han)),
  );
  if (expectedInitial !== canonical(dto.initialBoard)) {
    invalid('처음 보드가 상차림과 맞지 않습니다.');
  }

  // 수순 재생
  const pos = Position.fromBoard(boardFromJson(dto.initialBoard), 0);
  for (let i = 0; i < dto.moves.length; i++) {
    const move = dto.moves[i];
    const label = `${i + 1}번째 수`;
    if (gameEnd(pos))
      invalid(`${label}: 이미 끝난 대국에는 수를 더 둘 수 없습니다.`);
    const m = findLegalMove(pos, move);
    if (m === null) invalid(`${label}: 장기 규칙에 맞지 않는 수입니다.`);

    const from = squareOf(move.from.file, move.from.rank);
    const to = squareOf(move.to.file, move.to.rank);
    const piece = pos.board[from];
    const target = pos.board[to];
    const actualPiece: PieceJson = {
      side: indexToSide(sideOf(piece)),
      kind: KIND_NAMES[kindOf(piece)] as PieceJson['kind'],
    };
    const actualCaptured: PieceJson | null =
      from !== to && target !== 0
        ? {
            side: indexToSide(sideOf(target)),
            kind: KIND_NAMES[kindOf(target)] as PieceJson['kind'],
          }
        : null;
    if (!samePiece(move.piece, actualPiece))
      invalid(`${label}: 움직인 기물이 보드와 다릅니다.`);
    if (!samePiece(move.captured, actualCaptured))
      invalid(`${label}: 잡은 기물이 보드와 다릅니다.`);

    pos.makeMove(m!);
  }

  const board = boardToJson(pos.board);
  const turn = indexToSide(pos.side);
  if (JSON.stringify(board) !== canonical(dto.board))
    invalid('현재 보드가 수순을 재생한 결과와 다릅니다.');
  if (turn !== dto.turn) invalid('둘 차례가 수순을 재생한 결과와 다릅니다.');

  const end = gameEnd(pos);
  return {
    board,
    turn,
    end: end
      ? {
          winner: indexToSide(end.winner),
          reason: end.reason,
          detail: end.detail,
        }
      : null,
  };
}

const SIDE_LABELS: Record<SideName, string> = { cho: '초', han: '한' };

const DETAIL_LABELS: Record<EndDetail, string> = {
  checkmate: '외통',
  pass_behind: '점수가 뒤진 쪽의 한수쉼',
  low_score: '10점 이하 (한 수씩 더 둔 뒤)',
  move_limit: '200수 도달',
};

/** 재생 결과와 상태 · 결과가 서로 맞는지 확인 */
export function assertResultConsistent(
  dto: SaveGameDto,
  replay: ReplayResult,
): void {
  const { status, result } = dto;

  if (replay.end) {
    // 규칙으로 승패가 정해진 국면은 그 결과로 끝나야 함 (무승부는 없음)
    if (
      status !== 'finished' ||
      result?.reason !== replay.end.reason ||
      result.winner !== replay.end.winner
    ) {
      invalid(
        `${DETAIL_LABELS[replay.end.detail]}(으)로 대국이 끝났으므로 ${SIDE_LABELS[replay.end.winner]}의 승리(${replay.end.reason})로 기록해야 합니다.`,
      );
    }
    return;
  }

  if (status === 'playing') {
    if (result !== null && result !== undefined)
      invalid('진행 중인 대국에는 결과가 없어야 합니다.');
    return;
  }
  // 기권 · 시간패는 규칙으로 확인할 수 없지만 승자가 있어야 하고, 규칙으로 끝나는 사유는 쓸 수 없음
  if (!result) invalid('끝난 대국에는 결과가 필요합니다.');
  if (result!.reason !== 'resign' && result!.reason !== 'timeout') {
    invalid(
      '아직 규칙으로 끝나지 않은 국면이므로 기권(resign) 또는 시간패(timeout)로만 끝낼 수 있습니다.',
    );
  }
}

/** 플레이어 구성: 사람 한 명 + 엔진 한 명 (진영 표기도 맞아야 함) */
export function assertPlayers(dto: SaveGameDto): SideName {
  const { cho, han } = dto.players;
  if (cho.side !== 'cho' || han.side !== 'han')
    invalid('대국자의 진영 표기가 올바르지 않습니다.');
  const humans = [cho, han].filter((p) => p.type === 'human');
  if (humans.length !== 1)
    invalid('사람 한 명과 엔진 한 명이 두는 대국만 저장할 수 있습니다.');
  return humans[0].side;
}

export { positionFromJson, validatePosition };
