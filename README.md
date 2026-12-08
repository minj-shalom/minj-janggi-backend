# Minj Janggi Backend

장기 웹 게임(`minj-janggi-frontend`)의 백엔드입니다. 대국을 저장하고, **직접 구현한 장기 엔진**이 장기 규칙을 판정하고 난이도(입문 · 초급 · 중급 · 상급)에 맞게 수를 둡니다.

---

## 기술 스택

- TypeScript, Yarn (ESM), NestJS 12
- MikroORM 7 (`@mikro-orm/postgresql`, `@mikro-orm/nestjs`) + PostgreSQL
- class-validator · class-transformer, Swagger(`@nestjs/swagger`), `@nestjs/throttler`, helmet, winston
- 테스트: Vitest, Supertest

## 프로젝트 구조

`minj-shalom-backend` 와 같은 계층 구조입니다.

```
src/
  main.ts · app.setup.ts · app.module.ts · env.ts
  common/            상수 · 에러 코드(BusinessException) · 로거 · 인터셉터 · 데코레이터 · 공통 ENUM(status)
  infrastructure/    MikroORM 설정 · 요청 제한 · Swagger 설정
  domain/
    health/          헬스 체크 (DB 연결까지 확인)
    user/            게스트 인증 · 화면 설정
    reference/       난이도 · 상차림 · 시간 규칙 (기준 데이터)
    game/            대국 저장 · 조회 · 삭제 (수순을 장기 규칙으로 검증)
    engine/          엔진 API · 워커 풀
    janggi/          장기 규칙 + 엔진 (Nest 와 무관한 순수 TypeScript)
```

- 테이블 · 엔티티는 `minj-janggi-migration` 레포가 관리합니다. 이 앱은 스키마를 만들거나 바꾸지 않으며, 엔티티를 바꿀 때는 migration 레포의 엔티티와 함께 수정합니다.
- 행은 지우지 않고 `deleted_at` 만 기록합니다(소프트 딜리트). 무르기로 사라지는 수도 마찬가지입니다.

## API

모든 경로는 `/api` 로 시작하고, 응답은 `{ data, message }` 입니다. 오류는 `{ statusCode, errorCode, errorDesc, message }` 입니다. Swagger 문서는 로컬에서 `/docs` 입니다.

인증은 **게스트 토큰**입니다. `POST /api/users/guest` 로 받은 토큰을 이후 요청에 `Authorization: Bearer <토큰>` 으로 보냅니다. 토큰은 DB 에 해시로만 저장하므로 만들 때 한 번만 알려줍니다. (로그인(회원) 기능은 아직 없습니다.)

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/health` | | 헬스 체크 (DB 연결 불가 시 503) |
| GET | `/levels` · `/setups` · `/time-controls` | | 난이도 · 상차림 · 시간 규칙 |
| POST | `/users/guest` | | 게스트 만들기 (IP 당 1분 10회) |
| GET | `/users/me` | ✔ | 내 정보 |
| GET · PATCH | `/users/me/settings` | ✔ | 화면 설정 (소리 · 기물 표기 · 보드 테마 · 이동 힌트) |
| POST | `/rules/legal-moves` | ✔ | 합법 수 · 점수 · 대국 종료 판정 (`from` 으로 이동 힌트, `end` 에 승자 · 이유) |
| POST | `/engine/best-move` | ✔ | 난이도에 맞는 엔진의 다음 수 (IP 당 1분 120회) |
| GET | `/games` | ✔ | 내 대국 목록 (`status`, `limit`, `offset`) |
| GET · PUT · DELETE | `/games/:id` | ✔ | 대국 조회 · 저장(없으면 생성) · 삭제 |

- 대국 JSON 은 프론트의 `Game` 도메인 타입(version 2)과 같은 모양입니다.
- `PUT /games/:id` 는 서버가 수순을 **처음부터 장기 규칙대로 재생**해서 합법이 아닌 수(연속 한수쉼 포함), 맞지 않는 보드 · 차례, 맞지 않는 결과(외통 · 빅장 · 교착은 계가 승자)를 422 로 거부합니다. 시작한 대국의 난이도 · 상차림 · 시간 규칙은 바꿀 수 없고, 끝난 대국은 바꿀 수 없습니다.
- 다른 사용자의 대국은 없는 것과 똑같이 404 입니다.

## 장기 규칙 (`src/domain/janggi`)

차 · 포 · 마 · 상 · 사 · 장 · 졸/병의 이동, 궁성 대각선(차 · 포 · 졸 포함), 포의 받침 규칙(포는 포를 넘지도 잡지도 못함), 마 · 상의 막힘, 장군 · 외통 판정을 구현했습니다. 엔진과 **독립적으로 다시 구현한 기준 규칙**과 무작위 대국 수천 국면에서 수 생성 · 합법 수 · 장군 판정이 모두 같은지 테스트로 비교합니다. (`reference.spec.ts`)

**무승부는 없습니다.** 대국은 아래 중 하나로 끝나고, 결과의 `reason` 은 `checkmate` · `resign` · `timeout` · `score` · `pass` 입니다.

### 점수

남은 기물의 점수 합입니다. 초 · 한 기물 점수는 같고(졸 2 · 사 3 · 상 3 · 마 5 · 포 7 · 차 13, 장은 점수에 들어가지 않음), 한은 후공이라 덤 1.5점을 더 갖고 시작합니다. 그래서 **처음에는 초 72점 · 한 73.5점**이고 기물을 잃을 때마다 차감되며 동점은 없습니다. `/rules/legal-moves` 의 `scores` 로도 알 수 있습니다.

### 대국이 끝나는 경우

| 이유 (`detail`) | `reason` | 승자 |
|---|---|---|
| `checkmate` 외통 | `checkmate` | 장을 잡은 쪽 |
| `pass_behind` 점수가 **뒤진 쪽이 한수쉼**을 함 | `pass` | 상대 |
| `low_score` 어느 한 쪽이 **10점 이하**가 됨 | `score` | 점수가 앞선 쪽 |
| `move_limit` **200수**(한수쉼 포함)에 도달 | `score` | 점수가 앞선 쪽 |
| 기권 · 시간패 (화면에서 정해짐, 규칙으로 판정하지 않음) | `resign` · `timeout` | 상대 |

판정 우선순위는 위 표의 앞에서부터(한수쉼 패배 → 외통 → 10점 이하 → 200수)입니다.

**빅장**(두 장이 같은 줄에서 사이에 기물 없이 마주 봄)은 대국을 끝내지 않습니다. 장은 궁성 밖으로 못 나가서 서로를 잡을 수 없으므로 그냥 이어서 둡니다.

### 한수쉼

장군이 아니면 언제든 둘 수 있고 **연달아서도** 둘 수 있습니다. 장의 칸에서 제자리 수(`from == to`)로 표현합니다. 다만 **점수가 뒤진 쪽이 쉬면 그 자리에서 패배**합니다. 점수가 앞선 쪽은 마음껏 쉴 수 있습니다. 국면만 보내는 `/rules/legal-moves` · `/engine/best-move` 에서는 직전 수가 한수쉼이었는지(`lastMovePassed`)와 지금까지 둔 수(`moveCount`)를 함께 보내야 판정이 정확합니다.

엔진은 이 규칙대로 둡니다. 점수가 앞서면 한수쉼도 편하게 쓰고, 뒤지면 한수쉼(패배)을 피합니다.

### 반복 수

아래 두 가지 수는 둘 수 없습니다. 모바일 장기 앱에서 막히는 수에 맞춘 규칙으로, 앱의 전체 규칙을 확인한 것은 아닙니다.

- **같은 국면**(둘 차례 포함)을 4번째로 만드는 수
- **왕복수**: 한 기물이 두 칸을 왕복해서 같은 칸에 3번째로 들어가는 수. 자기 수만 이어서 보면 `→가, 가→나, 나→가, 가→나` 다음의 `나→가` 입니다. 상대가 무엇을 두었는지는 보지 않고, 중간에 다른 기물을 두거나 한수쉼을 하면 처음부터 다시 셉니다. 장군을 부르거나 기물을 잡는 수도 똑같이 막습니다.

그러면 둘 수가 하나도 없을 때(한수쉼 포함)는 막지 않습니다. `/rules/legal-moves` · `/engine/best-move` 에서는 수순(`history`)을 보내야 적용됩니다.

## 엔진 난이도

서버가 직접 만든 탐색 엔진입니다. 난이도마다 탐색 설정이 다르고, 설정은 DB 의 `level.engine_options` 에서 읽습니다(코드 기본값 위에 덮어씀, 서버가 감당할 범위로 제한).

| 난이도 | 설정 | 특징 |
|---|---|---|
| 입문 | 1수 앞, 정지 탐색 없음, 35% 는 아무 수나 둠 | 지켜진 기물도 덥석 잡고 실수가 많음 |
| 초급 | 2수 앞, 12% 실수 | 바로 잡히는 수는 대체로 피함 |
| 중급 | 4수 앞 + 정지 탐색 + 가지치기, 실수 없음 | 전술은 잘 보지만 깊은 수읽기는 한계 |
| 상급 | 최대 40수, **10초**, 풀 기능 탐색 | 시간이 허락하는 한 깊게 읽음 (초기 국면에서 약 12수, 초당 300만 노드 이상) |

탐색 기능: 알파-베타(PVS) · 반복 심화(aspiration window) · 전치표(Zobrist) · 수 정렬(전치표 수 · 잡기 MVV-LVA · 킬러 · 히스토리) · 정지 탐색 · 장군 확장 · 널무브 · 후순위 수 축소(LMR) · 가지치기.

난이도끼리 실제 대국을 시켜 서열을 확인했습니다. (수 시간을 줄여서 진행)

- 초급 8승 : 입문 0승, 중급 8승 : 초급 0승, 상급 7승 : 중급 1승 (무승부 없음, 외통 또는 계가로 종료)
- 상급 600ms 7승 · 1무 : 상급 60ms 0승 (생각하는 시간이 늘수록 강해짐. 무승부 규칙을 없애기 전에 잰 값)

엔진은 `worker_threads` 풀에서 돌아서 상급이 생각하는 동안에도 API 가 막히지 않습니다. 워커 수는 `ENGINE_WORKERS`(기본: CPU 수 - 1), 기다릴 수 있는 요청은 8개이고 넘으면 503 입니다.

## 환경 변수

`.env.local` (또는 `.env.<NODE_ENV>`) 또는 컨테이너 환경 변수입니다. 컨테이너는 `minj-janggi-deployments` 의 `.env.postgres` · `.env.backend` 로 받습니다.

| 이름 | 설명 |
|---|---|
| `PORT` | 서버 포트 (기본 3000) |
| `POSTGRES_HOST` · `POSTGRES_PORT` · `POSTGRES_USER` · `POSTGRES_PASSWORD` · `POSTGRES_DB` | DB 접속 정보 |
| `ACCESS_ORIGIN_DOMAIN` | 허용할 프론트 주소 (쉼표 구분, `localhost:3000` · `localhost:5173` 은 기본 허용) |
| `APP_VERSION` | 프로덕트 버전 (헬스 체크에 표시, 기본 `dev`) |
| `SWAGGER_ID` · `SWAGGER_PW` | 둘 다 지정하면 `/docs` 에 기본 인증 (production 에서는 문서를 열지 않음) |
| `ENGINE_WORKERS` | 엔진 워커 수 (1~8) |

## 개발

```bash
yarn start:dev      # watch 모드 (보통은 minj-janggi-deployments 의 docker compose 로 실행)
yarn build
yarn lint
yarn test           # 단위 테스트 (규칙 · 엔진)
yarn test:e2e       # API 테스트 (실제 DB 필요, 아래 참고)
```

Node 는 22.22 / 24.15 이상이 필요합니다. (Nest 12 도구 요구 사항)

### e2e 테스트

실제 PostgreSQL 에 연결하는 테스트라서 마이그레이션과 시딩이 끝난 **테스트용 DB** 가 필요하고, `POSTGRES_DB` 가 없으면 건너뜁니다. 개발 DB 와 섞이지 않게 별도 DB 를 만드세요.

```bash
# 1) 테스트용 DB 만들기 + 마이그레이션 · 시딩 (minj-janggi-migration 에서, DB_NAME 만 바꿔서)
DB_NAME=minj_janggi_db_e2e yarn migration:up:local
DB_NAME=minj_janggi_db_e2e yarn migration:seeder:local

# 2) 테스트 실행
POSTGRES_HOST=localhost POSTGRES_PORT=5434 POSTGRES_USER=... POSTGRES_PASSWORD=... POSTGRES_DB=minj_janggi_db_e2e yarn test:e2e
```
