import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  refreshSchema,
  requestOtpSchema,
  totpCodeSchema,
  updateProfileSchema,
  verifyOtpSchema,
  type AuthSession,
  type AuthUser,
  type RefreshInput,
  type RequestOtpInput,
  type TotpCodeInput,
  type TotpSetup,
  type UpdateProfileInput,
  type VerifyOtpInput,
} from '@cinekart/contracts';
import { users, type Database } from '@cinekart/db';
import { eq, sql } from 'drizzle-orm';
import type Redis from 'ioredis';
import type { Request, Response } from 'express';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { DB, REDIS } from '../infra/infra.module';
import { isUniqueViolation } from '../common/db-errors';
import { audienceOf, loadAuthUser } from './auth-user';
import { OtpService } from './otp.service';
import { clearSessionCookie, clientInfo, readSessionCookie, setSessionCookie } from './session-cookie';
import { TokensService, type IssuedSession } from './tokens.service';
import { TotpService } from './totp.service';

const TOTP_SETUP_TTL_SEC = 600;

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
    private readonly totp: TotpService,
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ───────── Customers: phone OTP (sign-in and sign-up are the same step) ─────────

  @Public()
  @Post('otp/request')
  @HttpCode(202)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput) {
    const { devCode } = await this.otp.request(body.phone);
    return { sent: true, ...(devCode ? { devCode } : {}) };
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async verifyOtp(
    @Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession & { isNewUser: boolean }> {
    await this.otp.verify(body.phone, body.code);

    // First successful OTP creates the customer account. A phone that belongs to a staff account is refused.
    const [existing] = await this.db.select().from(users).where(eq(users.phone, body.phone));
    if (existing && existing.role !== 'customer') {
      throw new UnauthorizedException({ code: 'WRONG_PORTAL', message: 'Use the partner or admin sign-in for this account' });
    }
    const [user] = await this.db
      .insert(users)
      .values({ phone: body.phone, lastLoginAt: new Date() })
      .onConflictDoUpdate({ target: users.phone, set: { lastLoginAt: sql`now()` } })
      .returning();
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException({ code: 'ACCOUNT_BLOCKED', message: 'This account is not active' });
    }
    const issued = await this.tokens.issue(await loadAuthUser(this.db, user), clientInfo(req));
    return { ...this.send(issued, res), isNewUser: !existing };
  }

  // ───────── Sessions (all portals) ─────────

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body(new ZodPipe(refreshSchema)) { audience }: RefreshInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const presented = readSessionCookie(req, audience);
    if (!presented) throw new UnauthorizedException({ code: 'REFRESH_MISSING', message: 'Sign in required' });
    try {
      const issued = await this.tokens.rotate(presented, clientInfo(req));
      if (audienceOf(issued.session.user.role) !== audience) {
        await this.tokens.revoke(issued.refreshToken);
        throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired. Sign in again.' });
      }
      return this.send(issued, res);
    } catch (e) {
      clearSessionCookie(res, audience);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body(new ZodPipe(refreshSchema)) { audience }: RefreshInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const presented = readSessionCookie(req, audience);
    if (presented) await this.tokens.revoke(presented);
    clearSessionCookie(res, audience);
  }

  // ───────── Profile ─────────

  @Get('me')
  async me(@CurrentUser() current: RequestUser): Promise<AuthUser> {
    return loadAuthUser(this.db, await this.userRow(current.id));
  }

  @Patch('me')
  async updateMe(
    @CurrentUser() current: RequestUser,
    @Body(new ZodPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<AuthUser> {
    try {
      const [row] = await this.db
        .update(users)
        .set({ ...(body.name !== undefined && { name: body.name }), ...(body.email !== undefined && { email: body.email }) })
        .where(eq(users.id, current.id))
        .returning();
      if (!row) throw new NotFoundException();
      return loadAuthUser(this.db, row);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'That email is already in use' });
      throw e;
    }
  }

  // ───────── Two-factor (staff) ─────────

  /** Step 1: generate a secret to scan. Nothing is saved to the account until the code is confirmed. */
  @Roles('partner_staff', 'admin')
  @Post('totp/setup')
  @HttpCode(200)
  async totpSetup(@CurrentUser() current: RequestUser): Promise<TotpSetup> {
    const user = await this.userRow(current.id);
    if (user.totpSecretEnc) throw new ConflictException({ code: 'TOTP_ALREADY_ENABLED', message: 'Two-factor is already on' });
    const secret = this.totp.generateSecret();
    await this.redis.set(`totp:pending:${user.id}`, this.totp.encrypt(secret), 'EX', TOTP_SETUP_TTL_SEC);
    return { secret, otpauthUri: this.totp.otpauthUri(secret, user.email ?? user.id) };
  }

  /** Step 2: prove the authenticator works, then switch two-factor on. */
  @Roles('partner_staff', 'admin')
  @Post('totp/enable')
  @HttpCode(200)
  async totpEnable(
    @CurrentUser() current: RequestUser,
    @Body(new ZodPipe(totpCodeSchema)) body: TotpCodeInput,
  ): Promise<AuthUser> {
    const pending = await this.redis.get(`totp:pending:${current.id}`);
    if (!pending) throw new ConflictException({ code: 'TOTP_SETUP_EXPIRED', message: 'Start the setup again' });
    const secret = this.totp.decrypt(pending);
    if (!(await this.totp.verify(current.id, secret, body.code))) {
      throw new UnauthorizedException({ code: 'TOTP_INVALID', message: 'That code is not right. Check your authenticator app.' });
    }
    const [row] = await this.db.update(users).set({ totpSecretEnc: pending }).where(eq(users.id, current.id)).returning();
    await this.redis.del(`totp:pending:${current.id}`);
    return loadAuthUser(this.db, row!);
  }

  /** Partners may turn two-factor off with a valid code. Admins can never turn it off. */
  @Roles('partner_staff')
  @Delete('totp')
  @HttpCode(200)
  async totpDisable(
    @CurrentUser() current: RequestUser,
    @Body(new ZodPipe(totpCodeSchema)) body: TotpCodeInput,
  ): Promise<AuthUser> {
    const user = await this.userRow(current.id);
    if (!user.totpSecretEnc) throw new ConflictException({ code: 'TOTP_NOT_ENABLED', message: 'Two-factor is not on' });
    if (!(await this.totp.verify(user.id, this.totp.decrypt(user.totpSecretEnc), body.code))) {
      throw new UnauthorizedException({ code: 'TOTP_INVALID', message: 'That code is not right.' });
    }
    const [row] = await this.db.update(users).set({ totpSecretEnc: null }).where(eq(users.id, user.id)).returning();
    return loadAuthUser(this.db, row!);
  }

  private async userRow(id: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    if (!user) throw new NotFoundException();
    return user;
  }

  private send(issued: IssuedSession, res: Response): AuthSession {
    setSessionCookie(res, this.env, audienceOf(issued.session.user.role), issued);
    return issued.session;
  }
}
