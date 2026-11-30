import { Module } from '@nestjs/common';
import { GameService } from './application/game.service.js';
import { GameController } from './presentation/game.controller.js';

@Module({
  controllers: [GameController],
  providers: [GameService],
  exports: [GameService],
})
export class GameModule {}
