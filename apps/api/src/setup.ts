import { type INestApplication, VersioningType } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ApiExceptionFilter } from './common/http-exception.filter';
import { ENV, type Env } from './config/env';

/** Shared by main.ts and the e2e tests, so tests run the exact production pipeline. */
export function configureApp(app: INestApplication): INestApplication {
  const env = app.get<Env>(ENV);
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
  // Behind Caddy/Cloudflare: trust the proxy for req.ip (rate limits, audit logs).
  (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);
  return app;
}
