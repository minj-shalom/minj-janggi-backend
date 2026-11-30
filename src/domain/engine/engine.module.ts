import { Module } from '@nestjs/common';
import { EngineService } from './application/engine.service.js';
import { EnginePoolService } from './infrastructure/engine-pool.service.js';
import { EngineController } from './presentation/engine.controller.js';

@Module({
  controllers: [EngineController],
  providers: [EngineService, EnginePoolService],
  exports: [EngineService],
})
export class EngineModule {}
