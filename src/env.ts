import { config } from 'dotenv';

/** 환경 변수 로드 (.env.{NODE_ENV}, 기본값 local) - 다른 모듈보다 먼저 import 해야 합니다. */
config({ path: `.env.${process.env.NODE_ENV || 'local'}` });
