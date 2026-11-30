import { DocumentBuilder } from '@nestjs/swagger';

export const swaggerConfig = new DocumentBuilder()
  .setTitle('Minj Janggi')
  .setDescription('This document is for Minj Janggi API Swagger Document.')
  .setVersion('0.1')
  .addTag('Minj Janggi')
  .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'Bearer')
  .build();
