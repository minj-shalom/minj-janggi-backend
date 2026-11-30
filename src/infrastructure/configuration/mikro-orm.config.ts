import '../../env.js';
import { defineConfig, PostgreSqlDriver } from '@mikro-orm/postgresql';
import { SqlHighlighter } from '@mikro-orm/sql-highlighter';
import { AppUser } from '../../domain/user/domain/app-user.entity.js';
import { UserSetting } from '../../domain/user/domain/user-setting.entity.js';
import { Level } from '../../domain/reference/domain/level.entity.js';
import { Setup } from '../../domain/reference/domain/setup.entity.js';
import { TimeControl } from '../../domain/reference/domain/time-control.entity.js';
import { Game } from '../../domain/game/domain/game.entity.js';
import { GamePlayer } from '../../domain/game/domain/game-player.entity.js';
import { GameMove } from '../../domain/game/domain/game-move.entity.js';

/**
 * 테이블 · 엔티티는 minj-janggi-migration 레포가 관리합니다. (이 앱은 스키마를 만들거나 바꾸지 않음)
 * 엔티티를 바꿀 때는 migration 레포의 엔티티와 함께 수정하세요.
 */
const MikroOrmConfig = defineConfig({
  driver: PostgreSqlDriver,
  dbName: process.env.POSTGRES_DB,
  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT),
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  highlighter: new SqlHighlighter(),
  logger: console.log.bind(console),
  debug: process.env.NODE_ENV === 'development',
  allowGlobalContext: true,
  entities: [
    AppUser,
    UserSetting,
    Level,
    Setup,
    TimeControl,
    Game,
    GamePlayer,
    GameMove,
  ],
});

export default MikroOrmConfig;
