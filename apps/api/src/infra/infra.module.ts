import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, type Database } from '@cinekart/db';
import Redis from 'ioredis';
import { ENV, loadEnv, type Env } from '../config/env';

export const DB = Symbol('DB');
export const REDIS = Symbol('REDIS');

@Injectable()
class InfraLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject('DB_CLOSE') private readonly closeDb: () => Promise<void>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.closeDb(), this.redis.quit()]);
  }
}

/** Process-wide singletons: validated env, the Postgres pool and the Redis client. */
@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    {
      provide: 'DB_HANDLE',
      inject: [ENV],
      useFactory: (env: Env) => createDb({ url: env.DATABASE_URL, max: env.DB_POOL_MAX }),
    },
    { provide: DB, inject: ['DB_HANDLE'], useFactory: (h: { db: Database }) => h.db },
    { provide: 'DB_CLOSE', inject: ['DB_HANDLE'], useFactory: (h: { close: () => Promise<void> }) => h.close },
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) => new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3, lazyConnect: false }),
    },
    InfraLifecycle,
  ],
  exports: [ENV, DB, REDIS],
})
export class InfraModule {}
