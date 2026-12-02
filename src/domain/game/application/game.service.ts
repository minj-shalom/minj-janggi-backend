import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Game } from '../domain/game.entity.js';
import { GamePlayer } from '../domain/game-player.entity.js';
import { GameMove } from '../domain/game-move.entity.js';
import { AppUser } from '../../user/domain/app-user.entity.js';
import { Level } from '../../reference/domain/level.entity.js';
import { Setup } from '../../reference/domain/setup.entity.js';
import { TimeControl } from '../../reference/domain/time-control.entity.js';
import {
  assertPlayers,
  assertResultConsistent,
  replayGame,
} from '../common/game-replay.js';
import { toGameResponse } from '../common/game.mapper.js';
import type {
  GameListQuery,
  SaveGameDto,
} from '../presentation/dto/request-dtos/game.request.dto.js';
import { BasicStatusEnum } from '../../../common/status/BasicStatusEnum.js';
import { GameStatusEnum } from '../../../common/status/GameStatusEnum.js';
import { PieceKindEnum } from '../../../common/status/PieceKindEnum.js';
import { PlayerTypeEnum } from '../../../common/status/PlayerTypeEnum.js';
import { ResultReasonEnum } from '../../../common/status/ResultReasonEnum.js';
import { SideEnum } from '../../../common/status/SideEnum.js';
import { BusinessException } from '../../../common/exceptions/exception/business.exception.js';
import { GameExceptionCode } from '../../../common/exceptions/error-codes/game.exception.codes.js';

const DEFAULT_LIMIT = 50;
const upper = <T extends string>(value: string) => value.toUpperCase() as T;

/**
 * 대국 저장 · 조회. 행은 지우지 않고 deleted_at 만 기록합니다. (무르기로 사라지는 수도 마찬가지)
 */
@Injectable()
export class GameService {
  constructor(private readonly em: EntityManager) {}

  /** 내 대국 목록 (최근 순) */
  async list(user: AppUser, query: GameListQuery) {
    const players = await this.em.find(
      GamePlayer,
      {
        user: user.id,
        deleted_at: null,
        game: {
          deleted_at: null,
          ...(query.status
            ? { status: upper<GameStatusEnum>(query.status) }
            : {}),
        },
      },
      {
        populate: ['game'],
        orderBy: { game: { updated_at: 'desc' } },
        limit: query.limit ?? DEFAULT_LIMIT,
        offset: query.offset ?? 0,
      },
    );
    return this.load(
      this.em,
      players.map((p) => p.game.id),
    );
  }

  async get(user: AppUser, id: string) {
    await this.findOwned(this.em, user, id);
    return (await this.load(this.em, [id]))[0];
  }

  /**
   * 대국을 저장합니다. (없으면 만들고, 있으면 바뀐 부분만 반영)
   * 수순은 서버가 장기 규칙대로 처음부터 재생해서 합법인지 확인합니다.
   */
  async save(user: AppUser, id: string, dto: SaveGameDto) {
    const humanSide = assertPlayers(dto);
    const replay = replayGame(dto);
    assertResultConsistent(dto, replay);

    await this.em.transactional(async (em) => {
      // 같은 대국의 저장이 동시에 들어오면(수를 둔 직후 저장과 주기적 자동 저장이 겹침) 둘 다 같은 수 번호를 넣으려다
      // 중복 제약에 걸리므로, 대국 id 로 잠가서 하나씩 처리함 (트랜잭션이 끝나면 자동으로 풀림)
      await em.execute('select pg_advisory_xact_lock(hashtext(?))', [id]);
      const now = new Date();
      const level = await em.findOne(Level, {
        code: upper(dto.level),
        deleted_at: null,
        status: BasicStatusEnum.ACTIVE,
      });
      const setups = await em.find(Setup, {
        code: { $in: [dto.setups.cho, dto.setups.han] },
        deleted_at: null,
      });
      const setupOf = (code: string) => setups.find((s) => s.code === code);
      const timeControl =
        (await em.findOne(TimeControl, {
          main_seconds: dto.timeControl.mainSeconds,
          byoyomi_seconds: dto.timeControl.byoyomiSeconds,
          byoyomi_periods: dto.timeControl.byoyomiPeriods,
          deleted_at: null,
          status: BasicStatusEnum.ACTIVE,
        })) ??
        (await em.findOne(TimeControl, { is_default: true, deleted_at: null }));
      if (
        !level ||
        !setupOf(dto.setups.cho) ||
        !setupOf(dto.setups.han) ||
        !timeControl
      ) {
        throw new BusinessException(GameExceptionCode.REFERENCE_NOT_FOUND);
      }

      const finished = dto.status === 'finished';
      const result = {
        status: finished ? GameStatusEnum.FINISHED : GameStatusEnum.PLAYING,
        winner:
          finished && dto.result?.winner
            ? upper<SideEnum>(dto.result.winner)
            : undefined,
        result_reason:
          finished && dto.result
            ? upper<ResultReasonEnum>(dto.result.reason)
            : undefined,
      };

      let game = await em.findOne(Game, { id });
      let players: GamePlayer[];

      if (!game) {
        game = em.create(Game, {
          id,
          level,
          time_control: timeControl,
          main_seconds: dto.timeControl.mainSeconds,
          byoyomi_seconds: dto.timeControl.byoyomiSeconds,
          byoyomi_periods: dto.timeControl.byoyomiPeriods,
          initial_board: dto.initialBoard,
          board: replay.board,
          turn: upper<SideEnum>(replay.turn),
          ...result,
          started_at: new Date(dto.createdAt),
          finished_at: finished ? now : undefined,
          created_by: user.id,
          updated_by: user.id,
        });
        players = (['cho', 'han'] as const).map((side) =>
          em.create(GamePlayer, {
            game: game!,
            side: upper<SideEnum>(side),
            type: upper<PlayerTypeEnum>(dto.players[side].type),
            user: side === humanSide ? user : undefined,
            name: dto.players[side].name,
            setup: setupOf(dto.setups[side])!,
            main_ms: dto.clocks[side].mainMs,
            period_ms: dto.clocks[side].periodMs,
            periods_left: dto.clocks[side].periodsLeft,
            created_by: user.id,
            updated_by: user.id,
          }),
        );
      } else {
        if (game.deleted_at)
          throw new BusinessException(GameExceptionCode.GAME_ID_CONFLICT);
        players = await em.find(
          GamePlayer,
          { game: id, deleted_at: null },
          { populate: ['setup', 'user'] },
        );
        if (!players.some((p) => p.user?.id === user.id))
          throw new BusinessException(GameExceptionCode.GAME_NOT_FOUND);

        await em.populate(game, ['level']);
        this.assertSettingsUnchanged(game, players, dto, humanSide);

        // 끝난 대국은 바꿀 수 없음 (같은 내용을 다시 보내는 것은 그대로 통과)
        if (game.status === GameStatusEnum.FINISHED) {
          const stored = await em.count(GameMove, {
            game: id,
            deleted_at: null,
          });
          // 기권 직전에 보낸 "진행 중" 저장(자동 저장 등)이 끝난 기록보다 늦게 도착할 수 있어요. 이미 끝난 기록을 그대로 두고 넘어감
          if (!finished) return;
          const same =
            finished &&
            stored === dto.moves.length &&
            game.result_reason === result.result_reason &&
            (game.winner ?? undefined) === result.winner;
          if (!same)
            throw new BusinessException(
              GameExceptionCode.INVALID_GAME,
              '이미 끝난 대국은 바꿀 수 없습니다.',
            );
          return;
        }

        game.board = replay.board;
        game.turn = upper<SideEnum>(replay.turn);
        game.status = result.status;
        game.winner = result.winner;
        game.result_reason = result.result_reason;
        if (finished) game.finished_at = now;
        game.updated_by = user.id;
        for (const p of players) {
          const side = p.side === SideEnum.CHO ? 'cho' : 'han';
          p.main_ms = dto.clocks[side].mainMs;
          p.period_ms = dto.clocks[side].periodMs;
          p.periods_left = dto.clocks[side].periodsLeft;
          p.updated_by = user.id;
        }
      }

      await this.syncMoves(em, user, game, dto, now);
    });

    return (await this.load(this.em, [id]))[0];
  }

  /** 대국을 지웁니다. (대국 · 대국자 · 수순 모두 deleted_at 만 기록) */
  async remove(user: AppUser, id: string) {
    await this.em.transactional(async (em) => {
      const game = await this.findOwned(em, user, id);
      const now = new Date();
      const players = await em.find(GamePlayer, { game: id, deleted_at: null });
      const moves = await em.find(GameMove, { game: id, deleted_at: null });
      for (const row of [game, ...players, ...moves]) {
        row.deleted_at = now;
        row.deleted_by = user.id;
      }
    });
  }

  /* ---------------------------------- 내부 ---------------------------------- */

  /** 내 대국인지 확인하고 돌려줌 (남의 대국이나 없는 대국은 똑같이 404) */
  private async findOwned(
    em: EntityManager,
    user: AppUser,
    id: string,
  ): Promise<Game> {
    const player = await em.findOne(
      GamePlayer,
      { game: { id, deleted_at: null }, user: user.id, deleted_at: null },
      { populate: ['game'] },
    );
    if (!player) throw new BusinessException(GameExceptionCode.GAME_NOT_FOUND);
    return player.game;
  }

  /** 시작한 뒤에는 난이도 · 상차림 · 시간 규칙 · 대국자 구성을 바꿀 수 없음 */
  private assertSettingsUnchanged(
    game: Game,
    players: GamePlayer[],
    dto: SaveGameDto,
    humanSide: 'cho' | 'han',
  ) {
    const bySide = (side: SideEnum) => players.find((p) => p.side === side);
    const same =
      game.level.code === upper(dto.level) &&
      game.main_seconds === dto.timeControl.mainSeconds &&
      game.byoyomi_seconds === dto.timeControl.byoyomiSeconds &&
      game.byoyomi_periods === dto.timeControl.byoyomiPeriods &&
      (['cho', 'han'] as const).every((side) => {
        const p = bySide(upper<SideEnum>(side));
        return (
          !!p &&
          p.setup.code === dto.setups[side] &&
          p.type === upper<PlayerTypeEnum>(dto.players[side].type) &&
          p.name === dto.players[side].name &&
          (p.type === PlayerTypeEnum.HUMAN) === (side === humanSide)
        );
      });
    if (!same)
      throw new BusinessException(GameExceptionCode.GAME_SETTINGS_IMMUTABLE);
  }

  /**
   * 저장된 수순과 보낸 수순을 비교해 달라진 지점부터 맞춥니다.
   * 사라진 수(무르기)는 deleted_at 만 기록하고, 새 수는 추가합니다.
   */
  private async syncMoves(
    em: EntityManager,
    user: AppUser,
    game: Game,
    dto: SaveGameDto,
    now: Date,
  ) {
    const stored = await em.find(
      GameMove,
      { game: game.id, deleted_at: null },
      { orderBy: { move_no: 'asc' } },
    );
    let keep = 0;
    while (
      keep < stored.length &&
      keep < dto.moves.length &&
      this.sameMove(stored[keep], dto.moves[keep])
    )
      keep++;

    for (const m of stored.slice(keep)) {
      m.deleted_at = now;
      m.deleted_by = user.id;
    }
    // 같은 수 번호를 다시 쓰므로(부분 유니크 인덱스), 지운 표시를 먼저 반영한 뒤 새 수를 넣음
    await em.flush();

    for (let i = keep; i < dto.moves.length; i++) {
      const move = dto.moves[i];
      em.create(GameMove, {
        game,
        move_no: i + 1,
        side: upper<SideEnum>(move.piece.side),
        piece: upper<PieceKindEnum>(move.piece.kind),
        from_file: move.from.file,
        from_rank: move.from.rank,
        to_file: move.to.file,
        to_rank: move.to.rank,
        captured_piece: move.captured
          ? upper<PieceKindEnum>(move.captured.kind)
          : undefined,
      });
    }
  }

  private sameMove(
    stored: GameMove,
    move: SaveGameDto['moves'][number],
  ): boolean {
    return (
      stored.from_file === move.from.file &&
      stored.from_rank === move.from.rank &&
      stored.to_file === move.to.file &&
      stored.to_rank === move.to.rank &&
      stored.piece === upper<PieceKindEnum>(move.piece.kind)
    );
  }

  /** 대국들을 대국자 · 수순과 함께 읽어 응답 모양으로 (입력 순서 유지) */
  private async load(em: EntityManager, ids: string[]) {
    if (ids.length === 0) return [];
    const games = await em.find(
      Game,
      { id: { $in: ids }, deleted_at: null },
      { populate: ['level'] },
    );
    const players = await em.find(
      GamePlayer,
      { game: { $in: ids }, deleted_at: null },
      { populate: ['setup'] },
    );
    const moves = await em.find(
      GameMove,
      { game: { $in: ids }, deleted_at: null },
      { orderBy: { move_no: 'asc' } },
    );
    return ids
      .map((id) => games.find((g) => g.id === id))
      .filter((g): g is Game => !!g)
      .map((g) =>
        toGameResponse(
          g,
          players.filter((p) => p.game.id === g.id),
          moves.filter((m) => m.game.id === g.id),
        ),
      );
  }
}
