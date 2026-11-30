import { APP_FILTER } from '@nestjs/core';
import { AllExceptionsFilter } from './common/exceptions/handler/all-exceptions.filter.js';
import { CommonModule } from './common/common.module.js';
import { ConfigurationModule } from './infrastructure/configuration/configuration.module.js';
import { HealthModule } from './domain/health/health.module.js';
import { UserModule } from './domain/user/user.module.js';
import { ReferenceModule } from './domain/reference/reference.module.js';
import { EngineModule } from './domain/engine/engine.module.js';
import { GameModule } from './domain/game/game.module.js';

export const DomainModules = [
  ConfigurationModule,
  CommonModule,
  HealthModule,
  UserModule,
  ReferenceModule,
  EngineModule,
  GameModule,
];

export const GlobalExceptionFilter = [
  { provide: APP_FILTER, useClass: AllExceptionsFilter },
];
