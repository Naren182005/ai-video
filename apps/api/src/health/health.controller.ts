import { Controller, Get, Inject, ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import type { Database } from '@cinekart/db';
import { sql } from 'drizzle-orm';
import type Redis from 'ioredis';
import { Public } from '../common/auth.decorators';
import { DB, REDIS } from '../infra/infra.module';

@Public()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Liveness: the process is up. */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: dependencies reachable. Used by the deploy health check and load balancer. */
  @Get('ready')
  async ready() {
    const [db, redis] = await Promise.allSettled([this.db.execute(sql`select 1`), this.redis.ping()]);
    const checks = { postgres: db.status === 'fulfilled', redis: redis.status === 'fulfilled' };
    if (!checks.postgres || !checks.redis) throw new ServiceUnavailableException({ code: 'NOT_READY', message: 'Dependencies unavailable', details: checks });
    return { status: 'ok', checks };
  }
}
