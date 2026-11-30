import { Module } from '@nestjs/common';
import { ReferenceService } from './application/reference.service.js';
import { ReferenceController } from './presentation/reference.controller.js';

@Module({
  controllers: [ReferenceController],
  providers: [ReferenceService],
  exports: [ReferenceService],
})
export class ReferenceModule {}
