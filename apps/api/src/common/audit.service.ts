import { createParamDecorator, type ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import { auditLogs, type Database } from '@cinekart/db';
import type { Request } from 'express';
import { DB } from '../infra/infra.module';
import type { RequestUser } from './auth.decorators';

export interface ActorInfo {
  id: string;
  role: string;
  ip?: string;
  userAgent?: string;
}

/** The authenticated caller plus request metadata, for audit entries. */
export const Actor = createParamDecorator((_: unknown, ctx: ExecutionContext): ActorInfo => {
  const req = ctx.switchToHttp().getRequest<Request & { user: RequestUser }>();
  return { id: req.user.id, role: req.user.role, ip: req.ip, userAgent: req.headers['user-agent'] };
});

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

const SENSITIVE = /password|secret|token|account(number|enc)|totp/i;

/** Strips anything credential-like before it is written to the log. */
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? '[redacted]' : redact(v)]));
  }
  return value;
}

/** Writes the who/what/when trail for admin and partner mutations. A failure never blocks the action itself. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  constructor(@Inject(DB) private readonly db: Database) {}

  async log(actor: ActorInfo, entry: AuditEntry): Promise<void> {
    try {
      await this.db.insert(auditLogs).values({
        actorId: actor.id,
        actorRole: actor.role,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: entry.before === undefined ? null : redact(entry.before),
        after: entry.after === undefined ? null : redact(entry.after),
        ip: actor.ip ?? null,
        userAgent: actor.userAgent?.slice(0, 300) ?? null,
      });
    } catch (e) {
      this.logger.error(`Could not write audit entry ${entry.action}: ${(e as Error).message}`);
    }
  }
}
