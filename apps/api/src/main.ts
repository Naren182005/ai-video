import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Local development reads the nearest .env up the tree (the monorepo root); production injects env vars. */
function loadLocalEnv(): void {
  if (process.env.NODE_ENV === 'production') return;
  for (let dir = __dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, '.env');
    if (existsSync(file)) return process.loadEnvFile(file);
  }
}
loadLocalEnv();

async function bootstrap() {
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('./app.module');
  const { configureApp } = await import('./setup');
  const { ENV } = await import('./config/env');

  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: true }));
  const env = app.get(ENV);
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();
