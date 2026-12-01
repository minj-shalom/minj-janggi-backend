import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Game } from '../src/domain/game/domain/game.entity.js';
import { GameMove } from '../src/domain/game/domain/game-move.entity.js';
import {
  Position,
  boardToJson,
  createInitialBoard,
  indexToSide,
  kindOf,
  legalMoves,
  moveFrom,
  moveTo,
  sideOf,
  KIND_NAMES,
  isPass,
} from '../src/domain/janggi/index.js';

/**
 * 실제 PostgreSQL 에 연결해서 API 전체를 확인하는 테스트입니다.
 * 마이그레이션과 시딩이 끝난 DB 가 필요해서 POSTGRES_DB 가 없으면 건너뜁니다. (README 참고)
 */
const hasDb = !!process.env.POSTGRES_DB;

type Json = Record<string, any>;

/** 초기 배치에서 시작해 count 수를 (합법 수 중 첫 번째로) 둔 대국 JSON */
function makeGame(count: number, overrides: Json = {}): Json {
  const initial = boardToJson(createInitialBoard('MSSM', 'SMSM'));
  const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
  const moves: Json[] = [];
  for (let i = 0; i < count; i++) {
    const m = legalMoves(pos).find((x) => !isPass(x))!;
    const piece = pos.board[moveFrom(m)];
    const target = pos.board[moveTo(m)];
    const pt = (sq: number) => ({ file: sq % 9, rank: Math.floor(sq / 9) });
    moves.push({
      from: pt(moveFrom(m)),
      to: pt(moveTo(m)),
      piece: {
        side: indexToSide(sideOf(piece)),
        kind: KIND_NAMES[kindOf(piece)],
      },
      captured:
        target === 0
          ? null
          : {
              side: indexToSide(sideOf(target)),
              kind: KIND_NAMES[kindOf(target)],
            },
    });
    pos.makeMove(m);
  }
  const clock = { mainMs: 300000, periodMs: 30000, periodsLeft: 3 };
  return {
    version: 2,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: 'playing',
    level: 'beginner',
    timeControl: { mainSeconds: 300, byoyomiSeconds: 30, byoyomiPeriods: 3 },
    setups: { cho: 'MSSM', han: 'SMSM' },
    players: {
      cho: { side: 'cho', type: 'human', name: '나' },
      han: { side: 'han', type: 'engine', name: '장기 AI' },
    },
    initialBoard: initial,
    board: boardToJson(pos.board),
    turn: indexToSide(pos.side),
    moves,
    clocks: { cho: clock, han: clock },
    result: null,
    ...overrides,
  };
}

/** 수순 JSON 으로 대국 JSON 을 만든다 (보드 · 차례는 도메인으로 재생해서 계산) */
function gameFromMoves(moves: Json[], overrides: Json = {}): Json {
  const base = makeGame(0);
  const pos = Position.fromBoard(createInitialBoard('MSSM', 'SMSM'), 0);
  for (const move of moves) {
    const m = legalMoves(pos).find(
      (x) =>
        moveFrom(x) === move.from.rank * 9 + move.from.file &&
        moveTo(x) === move.to.rank * 9 + move.to.file,
    );
    if (m === undefined) throw new Error('테스트의 수가 합법이 아닙니다');
    pos.makeMove(m);
  }
  return {
    ...base,
    moves,
    board: boardToJson(pos.board),
    turn: indexToSide(pos.side),
    ...overrides,
  };
}

/** 초 마(1,9)와 한 마(1,0)가 나갔다 들어오는 4수를 rounds 번 */
function horseShuffle(rounds: number): Json[] {
  const cho = { side: 'cho', kind: 'horse' };
  const han = { side: 'han', kind: 'horse' };
  const mv = (f: number[], t: number[], piece: Json) => ({
    from: { file: f[0], rank: f[1] },
    to: { file: t[0], rank: t[1] },
    piece,
    captured: null,
  });
  return Array.from({ length: rounds }, () => [
    mv([1, 9], [0, 7], cho),
    mv([1, 0], [0, 2], han),
    mv([0, 7], [1, 9], cho),
    mv([0, 2], [1, 0], han),
  ]).flat();
}

const choPass = {
  from: { file: 4, rank: 8 },
  to: { file: 4, rank: 8 },
  piece: { side: 'cho', kind: 'general' },
  captured: null,
};
const hanPass = {
  from: { file: 4, rank: 1 },
  to: { file: 4, rank: 1 },
  piece: { side: 'han', kind: 'general' },
  captured: null,
};

describe.skipIf(!hasDb)('API (e2e, 실제 DB)', () => {
  let app: INestApplication;
  let em: EntityManager;
  let token: string;
  let otherToken: string;
  const http = () => request(app.getHttpServer());
  const auth = (t = token) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    process.env.RATE_LIMIT_DISABLED = 'true';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    em = app.get(EntityManager);

    token = (await http().post('/api/users/guest').expect(201)).body.data.token;
    otherToken = (await http().post('/api/users/guest').expect(201)).body.data
      .token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('헬스 체크가 DB 연결까지 확인한다', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.body.data).toMatchObject({ status: 'ok', db: 'up' });
  });

  it('기준 데이터(난이도 · 상차림 · 시간 규칙)를 로그인 없이 조회한다', async () => {
    const levels = (await http().get('/api/levels').expect(200)).body.data;
    expect(levels.map((l: Json) => l.id)).toEqual([
      'beginner',
      'novice',
      'intermediate',
      'advanced',
      'master',
    ]);
    expect(levels.map((l: Json) => l.name)).toEqual([
      '입문',
      '초급',
      '중급',
      '상급',
      '최상',
    ]);

    const setups = (await http().get('/api/setups').expect(200)).body.data;
    expect(setups.map((s: Json) => s.id)).toEqual([
      'MSSM',
      'MSMS',
      'SMMS',
      'SMSM',
    ]);
    expect(setups[0].pattern).toEqual([
      'horse',
      'elephant',
      'elephant',
      'horse',
    ]);

    const times = (await http().get('/api/time-controls').expect(200)).body
      .data;
    expect(times.find((t: Json) => t.isDefault)).toMatchObject({
      mainSeconds: 300,
      byoyomiSeconds: 30,
      byoyomiPeriods: 3,
    });
  });

  describe('게스트 인증', () => {
    it('토큰이 없거나 틀리면 401', async () => {
      const none = await http().get('/api/users/me').expect(401);
      expect(none.body).toMatchObject({
        errorCode: 'UEC001',
        errorDesc: 'INVALID_GUEST_TOKEN',
      });
      await http().get('/api/users/me').set(auth('wrong-token')).expect(401);
      await http().get('/api/games').expect(401);
      await http().post('/api/engine/best-move').send({}).expect(401);
    });

    it('게스트를 만들고 내 정보를 조회한다 (토큰은 DB 에 해시로만 저장)', async () => {
      const me = (await http().get('/api/users/me').set(auth()).expect(200))
        .body.data;
      expect(me.type).toBe('guest');
      expect(me.nickname).toMatch(/^게스트-/);
      const row = await em
        .getConnection()
        .execute('select guest_token_hash from app_user where id = ?', [me.id]);
      expect(row[0].guest_token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(row[0].guest_token_hash).not.toBe(token);
    });
  });

  describe('화면 설정', () => {
    it('기본값을 돌려주고 보낸 항목만 바꾼다', async () => {
      const defaults = (
        await http().get('/api/users/me/settings').set(auth()).expect(200)
      ).body.data;
      expect(defaults).toEqual({
        sound: true,
        pieceStyle: 'hanja',
        boardTheme: 'wood',
        moveHints: true,
      });

      await http()
        .patch('/api/users/me/settings')
        .set(auth())
        .send({ pieceStyle: 'hangul' })
        .expect(200);
      const updated = (
        await http()
          .patch('/api/users/me/settings')
          .set(auth())
          .send({ moveHints: false })
          .expect(200)
      ).body.data;
      expect(updated).toEqual({
        sound: true,
        pieceStyle: 'hangul',
        boardTheme: 'wood',
        moveHints: false,
      });
      expect(
        (await http().get('/api/users/me/settings').set(auth()).expect(200))
          .body.data,
      ).toEqual(updated);
      // 다른 사용자의 설정은 그대로
      expect(
        (
          await http()
            .get('/api/users/me/settings')
            .set(auth(otherToken))
            .expect(200)
        ).body.data.pieceStyle,
      ).toBe('hanja');
    });

    it('올바르지 않은 값은 400', async () => {
      const res = await http()
        .patch('/api/users/me/settings')
        .set(auth())
        .send({ pieceStyle: 'latin' })
        .expect(400);
      expect(res.body.errorCode).toBe('CEC001');
    });
  });

  describe('규칙 · 엔진', () => {
    const initial = boardToJson(createInitialBoard('MSSM', 'SMSM'));

    it('합법 수를 장기 규칙대로 계산한다', async () => {
      const all = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board: initial, turn: 'cho' })
          .expect(200)
      ).body.data;
      expect(all.end).toBeNull();
      expect(all.inCheck).toBe(false);
      expect(all.scores).toEqual({ cho: 72, han: 73.5 });
      expect(all.moves.some((m: Json) => m.pass)).toBe(true); // 한수쉼도 합법 수
      expect(all.moves.length).toBeGreaterThan(20);

      // 마(1,9) 는 다리가 막히지 않은 두 칸으로 감
      const horse = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board: initial, turn: 'cho', from: { file: 1, rank: 9 } })
          .expect(200)
      ).body.data;
      expect(
        horse.moves.map((m: Json) => `${m.to.file},${m.to.rank}`).sort(),
      ).toEqual(['0,7', '2,7']);
    });

    it('보드 모양이 틀리면 400, 장기에 있을 수 없는 국면이면 422', async () => {
      await http()
        .post('/api/rules/legal-moves')
        .set(auth())
        .send({ board: [[null]], turn: 'cho' })
        .expect(400);
      const empty = Array.from({ length: 10 }, () =>
        Array.from({ length: 9 }, () => null),
      );
      const res = await http()
        .post('/api/rules/legal-moves')
        .set(auth())
        .send({ board: empty, turn: 'cho' })
        .expect(422);
      expect(res.body.errorCode).toBe('GEC005');
    });

    it('엔진이 난이도에 맞는 합법 수를 계산한다', async () => {
      const legal = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board: initial, turn: 'cho' })
          .expect(200)
      ).body.data.moves;
      for (const level of ['beginner', 'novice', 'intermediate']) {
        const res = await http()
          .post('/api/engine/best-move')
          .set(auth())
          .send({ position: { board: initial, turn: 'cho' }, level })
          .expect(200);
        const { move, pass } = res.body.data;
        expect(pass).toBe(false);
        expect(
          legal.some(
            (m: Json) =>
              JSON.stringify({ from: m.from, to: m.to }) ===
              JSON.stringify(move),
          ),
        ).toBe(true);
      }
    });

    it('상급 엔진은 한 수 외통을 찾는다', async () => {
      const board = Array.from({ length: 10 }, () =>
        Array.from({ length: 9 }, () => null),
      ) as any[][];
      board[9][3] = { side: 'cho', kind: 'general' };
      board[0][4] = { side: 'han', kind: 'general' };
      board[1][0] = { side: 'cho', kind: 'chariot' };
      board[3][8] = { side: 'cho', kind: 'chariot' };
      // 10점 이하이면 대국이 이미 끝난 것이므로 양쪽에 보조 기물을 둔다 (초 13점, 한 10점 + 덤)
      for (const file of [0, 1, 2, 6, 7]) {
        board[6][file] = { side: 'cho', kind: 'soldier' };
        board[4][file] = { side: 'han', kind: 'soldier' };
      }
      board[6][8] = { side: 'cho', kind: 'elephant' };
      const res = await http()
        .post('/api/engine/best-move')
        .set(auth())
        .send({ position: { board, turn: 'cho' }, level: 'advanced' })
        .expect(200);
      expect(res.body.data.move.to).toEqual({ file: 8, rank: 0 });
      expect(res.body.data.score).toBeGreaterThan(29000);
    }, 30_000);

    it('장군이면 멍군인 수만 합법이고 한수쉼은 불가하며, 엔진도 멍군을 둔다', async () => {
      // 초 장(4,9)이 한 차(0,9)에게 장군. 막거나 피할 방법: 장이 (4,8) 로 올라가는 것뿐
      const board = Array.from({ length: 10 }, () =>
        Array.from({ length: 9 }, () => null),
      ) as any[][];
      board[9][4] = { side: 'cho', kind: 'general' };
      board[0][3] = { side: 'han', kind: 'general' };
      board[9][0] = { side: 'han', kind: 'chariot' };
      for (const file of [0, 1, 2, 6, 7]) {
        board[5][file] = { side: 'cho', kind: 'soldier' }; // 장군을 막을 수 없는 먼 졸
        board[3][file] = { side: 'han', kind: 'soldier' };
      }
      board[5][8] = { side: 'cho', kind: 'elephant' };

      const info = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board, turn: 'cho' })
          .expect(200)
      ).body.data;
      expect(info.inCheck).toBe(true);
      expect(info.end).toBeNull();
      expect(info.moves.some((m: Json) => m.pass)).toBe(false);
      expect(
        info.moves.map(
          (m: Json) =>
            `${m.from.file},${m.from.rank}>${m.to.file},${m.to.rank}`,
        ),
      ).toEqual(['4,9>4,8']);

      // 장군을 피하는 칸이 아닌 기물에 대한 힌트는 비어 있음
      const soldier = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board, turn: 'cho', from: { file: 0, rank: 5 } })
          .expect(200)
      ).body.data;
      expect(soldier.moves).toEqual([]);

      // 엔진(초)도 멍군을 둠
      const res = await http()
        .post('/api/engine/best-move')
        .set(auth())
        .send({ position: { board, turn: 'cho' }, level: 'beginner' })
        .expect(200);
      expect(res.body.data.pass).toBe(false);
      expect(res.body.data.move).toEqual({
        from: { file: 4, rank: 9 },
        to: { file: 4, rank: 8 },
      });
    });

    it('이미 끝난 국면(200수)에는 엔진이 수를 두지 않는다 (409)', async () => {
      const res = await http()
        .post('/api/engine/best-move')
        .set(auth())
        .send({
          position: { board: initial, turn: 'cho', moveCount: 200 },
          level: 'beginner',
        })
        .expect(409);
      expect(res.body.errorCode).toBe('GEC008');
      const rules = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board: initial, turn: 'cho', moveCount: 200 })
          .expect(200)
      ).body.data;
      expect(rules.end).toEqual({
        winner: 'han',
        reason: 'score',
        detail: 'move_limit',
      });
      const passBehind = (
        await http()
          .post('/api/rules/legal-moves')
          .set(auth())
          .send({ board: initial, turn: 'han', lastMovePassed: true })
          .expect(200)
      ).body.data;
      expect(passBehind.end).toEqual({
        winner: 'han',
        reason: 'pass',
        detail: 'pass_behind',
      });
    });

    it('외통 국면에서는 409', async () => {
      const board = Array.from({ length: 10 }, () =>
        Array.from({ length: 9 }, () => null),
      ) as any[][];
      board[9][4] = { side: 'cho', kind: 'general' };
      board[0][3] = { side: 'han', kind: 'general' };
      board[9][0] = { side: 'han', kind: 'chariot' };
      board[8][0] = { side: 'han', kind: 'chariot' };
      const res = await http()
        .post('/api/engine/best-move')
        .set(auth())
        .send({ position: { board, turn: 'cho' }, level: 'beginner' })
        .expect(409);
      expect(res.body.errorCode).toBe('GEC008');
    });
  });

  describe('대국 저장 · 조회 · 삭제', () => {
    const id = crypto.randomUUID();

    it('새 대국을 저장하고 같은 모양으로 조회한다', async () => {
      const game = makeGame(4);
      const saved = (
        await http().put(`/api/games/${id}`).set(auth()).send(game).expect(200)
      ).body.data;
      expect(saved).toMatchObject({
        id,
        version: 2,
        status: 'playing',
        level: 'beginner',
        setups: { cho: 'MSSM', han: 'SMSM' },
        turn: game.turn,
        result: null,
      });
      expect(saved.moves).toEqual(game.moves);
      expect(saved.board).toEqual(game.board);
      expect(saved.clocks).toEqual(game.clocks);
      expect(saved.players).toEqual(game.players);

      const fetched = (
        await http().get(`/api/games/${id}`).set(auth()).expect(200)
      ).body.data;
      expect(fetched).toEqual(saved);
      const list = (await http().get('/api/games').set(auth()).expect(200)).body
        .data;
      expect(list.map((g: Json) => g.id)).toContain(id);
      expect(
        (await http().get('/api/games?status=finished').set(auth()).expect(200))
          .body.data,
      ).toHaveLength(0);
    });

    it('수를 더 두면 바뀐 부분만 반영한다', async () => {
      const saved = (
        await http()
          .put(`/api/games/${id}`)
          .set(auth())
          .send(makeGame(7))
          .expect(200)
      ).body.data;
      expect(saved.moves).toHaveLength(7);
      expect(await em.count(GameMove, { game: id, deleted_at: null })).toBe(7);
    });

    it('무르기는 행을 지우지 않고 삭제 일시만 기록한다', async () => {
      const saved = (
        await http()
          .put(`/api/games/${id}`)
          .set(auth())
          .send(makeGame(5))
          .expect(200)
      ).body.data;
      expect(saved.moves).toHaveLength(5);
      const rows = await em
        .getConnection()
        .execute(
          'select move_no, deleted_at is not null as deleted from game_move where game_id = ? order by id',
          [id],
        );
      expect(rows.filter((r: Json) => !r.deleted)).toHaveLength(5);
      expect(rows.filter((r: Json) => r.deleted).length).toBeGreaterThanOrEqual(
        2,
      ); // 6 · 7번째 수는 지워진 표시로 남음
      // 무른 자리에 다른 수를 다시 둘 수 있음
      const again = makeGame(6);
      expect(
        (
          await http()
            .put(`/api/games/${id}`)
            .set(auth())
            .send(again)
            .expect(200)
        ).body.data.moves,
      ).toHaveLength(6);
    });

    it('규칙에 맞지 않는 대국은 422', async () => {
      const game = makeGame(3);
      const illegal = {
        ...game,
        moves: [
          { ...game.moves[0], to: { file: 0, rank: 0 } },
          ...game.moves.slice(1),
        ],
      };
      const res = await http()
        .put(`/api/games/${id}`)
        .set(auth())
        .send(illegal)
        .expect(422);
      expect(res.body).toMatchObject({
        errorCode: 'GEC002',
        errorDesc: 'INVALID_GAME',
      });
      expect(res.body.message).toContain('1번째 수');

      const wrongBoard = { ...makeGame(3), board: makeGame(2).board };
      expect(
        (
          await http()
            .put(`/api/games/${id}`)
            .set(auth())
            .send(wrongBoard)
            .expect(422)
        ).body.errorCode,
      ).toBe('GEC002');
      const wrongTurn = { ...makeGame(3), turn: 'cho' };
      await http()
        .put(`/api/games/${id}`)
        .set(auth())
        .send(wrongTurn)
        .expect(422);
      // 외통이 아닌데 외통으로 끝났다고 하면 거부
      const fake = {
        ...makeGame(3),
        status: 'finished',
        result: { winner: 'cho', reason: 'checkmate' },
      };
      await http().put(`/api/games/${id}`).set(auth()).send(fake).expect(422);
    });

    it('시작한 대국의 난이도 · 상차림 · 시간 규칙은 바꿀 수 없다', async () => {
      const res = await http()
        .put(`/api/games/${id}`)
        .set(auth())
        .send(makeGame(2, { level: 'advanced' }))
        .expect(422);
      expect(res.body.errorCode).toBe('GEC004');
      const tc = makeGame(2, {
        timeControl: {
          mainSeconds: 600,
          byoyomiSeconds: 30,
          byoyomiPeriods: 3,
        },
      });
      expect(
        (await http().put(`/api/games/${id}`).set(auth()).send(tc).expect(422))
          .body.errorCode,
      ).toBe('GEC004');
    });

    it('다른 사용자의 대국은 보이지도 바꿀 수도 없다 (404)', async () => {
      await http().get(`/api/games/${id}`).set(auth(otherToken)).expect(404);
      await http()
        .put(`/api/games/${id}`)
        .set(auth(otherToken))
        .send(makeGame(2))
        .expect(404);
      await http().delete(`/api/games/${id}`).set(auth(otherToken)).expect(404);
      expect(
        (await http().get('/api/games').set(auth(otherToken)).expect(200)).body
          .data,
      ).toHaveLength(0);
    });

    it('기권으로 끝낸 대국은 같은 내용으로만 다시 저장할 수 있다', async () => {
      const resign = makeGame(6, {
        status: 'finished',
        result: { winner: 'han', reason: 'resign' },
      });
      const done = (
        await http()
          .put(`/api/games/${id}`)
          .set(auth())
          .send(resign)
          .expect(200)
      ).body.data;
      expect(done).toMatchObject({
        status: 'finished',
        result: { winner: 'han', reason: 'resign' },
      });
      await http().put(`/api/games/${id}`).set(auth()).send(resign).expect(200); // 같은 요청을 다시 보내도 OK
      const reopened = makeGame(6);
      expect(
        (
          await http()
            .put(`/api/games/${id}`)
            .set(auth())
            .send(reopened)
            .expect(422)
        ).body.errorCode,
      ).toBe('GEC002');
      expect(
        (
          await http().get('/api/games?status=finished').set(auth()).expect(200)
        ).body.data.map((g: Json) => g.id),
      ).toContain(id);
    });

    it('삭제는 행을 지우지 않고 삭제 일시만 기록한다', async () => {
      await http().delete(`/api/games/${id}`).set(auth()).expect(200);
      await http().get(`/api/games/${id}`).set(auth()).expect(404);
      expect(
        (await http().get('/api/games').set(auth()).expect(200)).body.data.map(
          (g: Json) => g.id,
        ),
      ).not.toContain(id);

      const stored = await em
        .getConnection()
        .execute(
          'select deleted_at is not null as deleted, deleted_by is not null as by from game where id = ?',
          [id],
        );
      expect(stored).toEqual([{ deleted: true, by: true }]);
      const alive = await em
        .getConnection()
        .execute(
          'select count(*)::int as n from game_move where game_id = ? and deleted_at is null',
          [id],
        );
      expect(alive[0].n).toBe(0);
      expect(await em.count(Game, { id })).toBe(1); // 행은 그대로

      // 같은 ID 로 다시 만들 수는 없음
      expect(
        (
          await http()
            .put(`/api/games/${id}`)
            .set(auth())
            .send(makeGame(1))
            .expect(409)
        ).body.errorCode,
      ).toBe('GEC003');
    });

    it('점수가 뒤진 쪽이 한수쉼을 하면 패배한다 (reason: pass)', async () => {
      const passId = crypto.randomUUID();
      // 처음에는 초 72 < 한 73.5 라서 초가 먼저 쉬면 초의 패배
      const lost = gameFromMoves([choPass], {
        status: 'finished',
        result: { winner: 'han', reason: 'pass' },
      });
      const saved = (
        await http()
          .put(`/api/games/${passId}`)
          .set(auth())
          .send(lost)
          .expect(200)
      ).body.data;
      expect(saved).toMatchObject({
        status: 'finished',
        result: { winner: 'han', reason: 'pass' },
      });
      const row = await em
        .getConnection()
        .execute('select result_reason, winner from game where id = ?', [
          passId,
        ]);
      expect(row[0]).toEqual({ result_reason: 'PASS', winner: 'HAN' });

      // 쉬었는데 대국이 계속된다고 하거나, 다른 사유 · 승자로 적으면 거부
      const keepGoing = gameFromMoves([choPass]);
      expect(
        (
          await http()
            .put(`/api/games/${crypto.randomUUID()}`)
            .set(auth())
            .send(keepGoing)
            .expect(422)
        ).body.errorCode,
      ).toBe('GEC002');
      const wrongReason = gameFromMoves([choPass], {
        status: 'finished',
        result: { winner: 'han', reason: 'score' },
      });
      await http()
        .put(`/api/games/${crypto.randomUUID()}`)
        .set(auth())
        .send(wrongReason)
        .expect(422);
      const wrongWinner = gameFromMoves([choPass], {
        status: 'finished',
        result: { winner: 'cho', reason: 'pass' },
      });
      await http()
        .put(`/api/games/${crypto.randomUUID()}`)
        .set(auth())
        .send(wrongWinner)
        .expect(422);
    });

    it('점수가 앞선 쪽은 한수쉼을 연달아 해도 된다', async () => {
      const cho = { side: 'cho', kind: 'horse' };
      const out = {
        from: { file: 1, rank: 9 },
        to: { file: 0, rank: 7 },
        piece: cho,
        captured: null,
      };
      const back = {
        from: { file: 0, rank: 7 },
        to: { file: 1, rank: 9 },
        piece: cho,
        captured: null,
      };
      const game = gameFromMoves([out, hanPass, back, hanPass]);
      const saved = (
        await http()
          .put(`/api/games/${crypto.randomUUID()}`)
          .set(auth())
          .send(game)
          .expect(200)
      ).body.data;
      expect(saved.status).toBe('playing');
      expect(saved.moves).toHaveLength(4);
    });

    it('200수가 되면 점수로 승부가 나고(한 73.5 : 초 72) 무승부는 없다', async () => {
      const limitId = crypto.randomUUID();
      const moves = horseShuffle(50);
      expect(moves).toHaveLength(200);
      const done = gameFromMoves(moves, {
        status: 'finished',
        result: { winner: 'han', reason: 'score' },
      });
      const saved = (
        await http()
          .put(`/api/games/${limitId}`)
          .set(auth())
          .send(done)
          .expect(200)
      ).body.data;
      expect(saved.moves).toHaveLength(200);
      expect(saved.result).toEqual({ winner: 'han', reason: 'score' });
      const row = await em
        .getConnection()
        .execute('select result_reason, winner from game where id = ?', [
          limitId,
        ]);
      expect(row[0]).toEqual({ result_reason: 'SCORE', winner: 'HAN' });

      // 199수까지는 진행 중, 201수는 불가, 점수가 진 쪽을 승자로 적는 것도 불가, 무승부 사유는 형식 오류
      const at199 = gameFromMoves(
        horseShuffle(49).concat(horseShuffle(1).slice(0, 3)),
      );
      await http()
        .put(`/api/games/${crypto.randomUUID()}`)
        .set(auth())
        .send(at199)
        .expect(200);
      const over = gameFromMoves(horseShuffle(50), {
        moves: horseShuffle(50).concat(horseShuffle(1).slice(0, 1)),
      });
      expect(
        (
          await http()
            .put(`/api/games/${crypto.randomUUID()}`)
            .set(auth())
            .send(over)
            .expect(422)
        ).body.message,
      ).toContain('201번째 수');
      const wrongWinner = gameFromMoves(moves, {
        status: 'finished',
        result: { winner: 'cho', reason: 'score' },
      });
      await http()
        .put(`/api/games/${crypto.randomUUID()}`)
        .set(auth())
        .send(wrongWinner)
        .expect(422);
      const draw = gameFromMoves(moves, {
        status: 'finished',
        result: { winner: 'han', reason: 'draw' },
      });
      expect(
        (
          await http()
            .put(`/api/games/${crypto.randomUUID()}`)
            .set(auth())
            .send(draw)
            .expect(400)
        ).body.errorCode,
      ).toBe('CEC001');
    });

    it('UUID 가 아닌 ID 는 400', async () => {
      await http().get('/api/games/not-a-uuid').set(auth()).expect(400);
    });
  });
});
