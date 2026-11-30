import './env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'debug', 'log', 'warn'],
  });
  configureApp(app);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0', () => {
    console.log(`
    ┌────────────────────────────────────────────────────────────────┐
      ✨   Name: Minj Janggi
      ✨   AccessOrigin: ${process.env.ACCESS_ORIGIN_DOMAIN || '(localhost 기본)'}
      ✨   Port: ${port}
      ✨   Environment: ${process.env.NODE_ENV}
      ✨   ServerTime: ${new Date().toISOString()}
    └────────────────────────────────────────────────────────────────┘
    `);
  });
}
await bootstrap();
