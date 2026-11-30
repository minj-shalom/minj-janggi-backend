import { Module } from '@nestjs/common';
import { DomainModules, GlobalExceptionFilter } from './index.js';

@Module({
  imports: [...DomainModules],
  providers: [...GlobalExceptionFilter],
})
export class AppModule {}
