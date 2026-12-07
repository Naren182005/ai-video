import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { refreshTokens, users, type Database } from '@cinekart/db';
import type { AuthSession, AuthUser } from '@cinekart/contracts';
import { and, eq, isNull } from 'drizzle-orm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';
import { loadAuthUser } from './auth-user';

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

export interface IssuedSession {
  session: AuthSession;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/**
 * Short-lived access JWTs plus opaque rotating refresh tokens (stored hashed).
 * Presenting an already-rotated refresh token is treated as theft: the whole family is revoked.
 */
@Injectable()
export class TokensService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly jwt: JwtService,
  ) {}

  async issue(user: AuthUser, client: ClientInfo, familyId: string = randomUUID()): Promise<IssuedSession> {
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + this.env.REFRESH_TTL_DAYS * 86_400_000);
    await this.db.insert(refreshTokens).values({
      userId: user.id,
      familyId,
      tokenHash: sha256(refreshToken),
      ip: client.ip,
      userAgent: client.userAgent?.slice(0, 300),
      expiresAt: refreshExpiresAt,
    });

    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return {
      session: { accessToken, expiresIn: this.env.JWT_ACCESS_TTL_SEC, user },
      refreshToken,
      refreshExpiresAt,
    };
  }

  async rotate(presented: string, client: ClientInfo): Promise<IssuedSession> {
    const invalid = () => new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired. Sign in again.' });

    const [row] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, sha256(presented)));
    if (!row || row.revokedAt || row.expiresAt < new Date()) throw invalid();

    if (row.rotatedAt) {
      // Reuse of a rotated token: someone else may hold this family. Kill every session in it.
      await this.revokeFamily(row.familyId);
      throw invalid();
    }

    // Mark rotated only if nobody else rotated it concurrently.
    const updated = await this.db
      .update(refreshTokens)
      .set({ rotatedAt: new Date() })
      .where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.rotatedAt)))
      .returning({ id: refreshTokens.id });
    if (updated.length === 0) {
      await this.revokeFamily(row.familyId);
      throw invalid();
    }

    const [user] = await this.db.select().from(users).where(eq(users.id, row.userId));
    if (!user || user.status !== 'active') throw invalid();
    return this.issue(await loadAuthUser(this.db, user), client, row.familyId);
  }

  async revoke(presented: string): Promise<void> {
    const [row] = await this.db
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, sha256(presented)));
    if (row) await this.revokeFamily(row.familyId);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }
}
