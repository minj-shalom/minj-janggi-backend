import { Game } from '../domain/game.entity.js';
import { GamePlayer } from '../domain/game-player.entity.js';
import { GameMove } from '../domain/game-move.entity.js';
import { GameStatusEnum } from '../../../common/status/GameStatusEnum.js';
import { SideEnum } from '../../../common/status/SideEnum.js';

const lower = (value: string) => value.toLowerCase();
const opposite = (side: SideEnum): SideEnum =>
  side === SideEnum.CHO ? SideEnum.HAN : SideEnum.CHO;

/** DB 의 대국(대국 · 대국자 · 수순)을 프론트의 Game 도메인 타입(version 2)과 같은 JSON 으로 */
export function toGameResponse(
  game: Game,
  players: GamePlayer[],
  moves: GameMove[],
) {
  const byside = (side: SideEnum) => players.find((p) => p.side === side)!;
  const cho = byside(SideEnum.CHO);
  const han = byside(SideEnum.HAN);
  const player = (p: GamePlayer) => ({
    side: lower(p.side),
    type: lower(p.type),
    name: p.name,
  });
  const clock = (p: GamePlayer) => ({
    mainMs: p.main_ms,
    periodMs: p.period_ms,
    periodsLeft: p.periods_left,
  });

  return {
    id: game.id,
    version: 2,
    createdAt: game.started_at.getTime(),
    updatedAt: game.updated_at.getTime(),
    status: lower(game.status),
    level: lower(game.level.code),
    timeControl: {
      mainSeconds: game.main_seconds,
      byoyomiSeconds: game.byoyomi_seconds,
      byoyomiPeriods: game.byoyomi_periods,
    },
    setups: { cho: cho.setup.code, han: han.setup.code },
    players: { cho: player(cho), han: player(han) },
    initialBoard: game.initial_board,
    board: game.board,
    turn: lower(game.turn),
    moves: [...moves]
      .sort((a, b) => a.move_no - b.move_no)
      .map((m) => ({
        from: { file: m.from_file, rank: m.from_rank },
        to: { file: m.to_file, rank: m.to_rank },
        piece: { side: lower(m.side), kind: lower(m.piece) },
        captured: m.captured_piece
          ? { side: lower(opposite(m.side)), kind: lower(m.captured_piece) }
          : null,
      })),
    clocks: { cho: clock(cho), han: clock(han) },
    result:
      game.status === GameStatusEnum.FINISHED && game.result_reason
        ? {
            winner: game.winner ? lower(game.winner) : null,
            reason: lower(game.result_reason),
          }
        : null,
  };
}
