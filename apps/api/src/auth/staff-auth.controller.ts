import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  AUTH_ERROR,
  changePasswordSchema,
  partnerRegisterSchema,
  staffLoginSchema,
  type AuthSession,
  type ChangePasswordInput,
  type PartnerRegisterInput,
  type StaffLoginInput,
} from '@cinekart/contracts';
import { adminProfiles, partners, partnerStaff, refreshTokens, users, type Database } from '@cinekart/db';
import { eq } from 'drizzle-orm';
import type Redis from 'ioredis';
import type { Request, Response } from 'express';
import { AuditService } from '../common/audit.service';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/auth.decorators';
import { isUniqueViolation } from '../common/db-errors';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { DB, REDIS } from '../infra/infra.module';
import { audienceOf, loadAuthUser, type UserRow } from './auth-user';
import { PasswordService } from './password.service';
import { clientInfo, setSessionCookie } from './session-cookie';
import { TokensService } from './tokens.service';
import { TotpService } from './totp.service';

const MAX_FAILURES = 5;
const LOCK_SEC = 15 * 60;

const invalidCredentials = () =>
  new UnauthorizedException({ code: AUTH_ERROR.INVALID_CREDENTIALS, message: 'Incorrect email or password' });

/** Partner and admin sign-in. Admin accounts are never created here — see `pnpm admin:create`. */
@Controller({ path: 'auth/staff', version: '1' })
export class StaffAuthController {
  constructor(
    private readonly passwords: PasswordService,
    private readonly totp: TotpService,
    private readonly tokens: TokensService,
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  /** A theater company signs up: creates the company (pending KYC), its owner account, and signs in. */
  @Public()
  @Post('register')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async registerPartner(
    @Body(new ZodPipe(partnerRegisterSchema)) body: PartnerRegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const passwordHash = await this.passwords.hash(body.password);
    try {
      const user = await this.db.transaction(async (tx) => {
        const [partner] = await tx
          .insert(partners)
          .values({ legalName: body.legalName, brandName: body.brandName, status: 'pending_kyc' })
          .returning();
        const [created] = await tx
          .insert(users)
          .values({
            role: 'partner_staff',
            email: body.email,
            phone: body.phone ?? null,
            name: body.name,
            passwordHash,
            lastLoginAt: new Date(),
          })
          .returning();
        await tx.insert(partnerStaff).values({ partnerId: partner!.id, userId: created!.id, role: 'owner' });
        return created!;
      });
      const issued = await this.tokens.issue(await loadAuthUser(this.db, user), clientInfo(req));
      setSessionCookie(res, this.env, 'partner', issued);
      return issued.session;
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException({ code: 'ACCOUNT_EXISTS', message: 'An account with this email or phone already exists' });
      }
      throw e;
    }
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async login(
    @Body(new ZodPipe(staffLoginSchema)) body: StaffLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const failKey = `login:fail:${body.email}`;
    if (Number(await this.redis.get(failKey)) >= MAX_FAILURES) {
      throw new HttpException(
        { code: AUTH_ERROR.ACCOUNT_LOCKED, message: 'Too many failed attempts. Try again in 15 minutes.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const fail = async <T extends Error>(error: T): Promise<never> => {
      const n = await this.redis.incr(failKey);
      if (n === 1) await this.redis.expire(failKey, LOCK_SEC);
      throw error;
    };

    const [user] = await this.db.select().from(users).where(eq(users.email, body.email));
    // Verify even when the account is missing, so response time never reveals which emails exist.
    const passwordOk = await this.passwords.verify(user?.passwordHash, body.password);
    const expectedRole = body.portal === 'admin' ? 'admin' : 'partner_staff';
    if (!user || !passwordOk || user.role !== expectedRole || user.status !== 'active') return fail(invalidCredentials());

    await this.checkAccess(user, body.portal, req);

    // Second factor. Admins must have it; partners have it when they've turned it on.
    if (user.totpSecretEnc) {
      if (!body.totp) {
        throw new UnauthorizedException({ code: AUTH_ERROR.TOTP_REQUIRED, message: 'Enter the code from your authenticator app' });
      }
      if (!(await this.totp.verify(user.id, this.totp.decrypt(user.totpSecretEnc), body.totp))) {
        return fail(new UnauthorizedException({ code: AUTH_ERROR.TOTP_INVALID, message: 'That code is not right. Check your authenticator app.' }));
      }
    } else if (user.role === 'admin') {
      throw new ForbiddenException({ code: 'TOTP_NOT_ENROLLED', message: 'This admin account has no two-factor set up. Contact the platform owner.' });
    }

    await this.redis.del(failKey);
    await this.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const issued = await this.tokens.issue(await loadAuthUser(this.db, user), clientInfo(req));
    setSessionCookie(res, this.env, audienceOf(user.role), issued);
    return issued.session;
  }

  /**
   * Changes the signed-in staff member's password (also clears a forced-change flag set on temporary passwords).
   * Every existing session is revoked and a fresh one is returned, so a stolen old session cannot outlive the change.
   */
  @Roles('partner_staff', 'admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password')
  @HttpCode(200)
  async changePassword(
    @CurrentUser() current: RequestUser,
    @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const [user] = await this.db.select().from(users).where(eq(users.id, current.id));
    if (!user || !(await this.passwords.verify(user.passwordHash, body.currentPassword))) {
      throw new UnauthorizedException({ code: 'WRONG_PASSWORD', message: 'Your current password is not right' });
    }
    if (body.currentPassword === body.newPassword) {
      throw new ConflictException({ code: 'PASSWORD_UNCHANGED', message: 'Choose a password different from the current one' });
    }
    const passwordHash = await this.passwords.hash(body.newPassword);
    await this.db.update(users).set({ passwordHash, passwordMustChange: false }).where(eq(users.id, user.id));
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, user.id));
    await this.audit.log({ id: user.id, role: user.role, ip: req.ip }, { action: 'auth.password_change', entityType: 'user', entityId: user.id });
    const fresh = { ...user, passwordMustChange: false };
    const issued = await this.tokens.issue(await loadAuthUser(this.db, fresh), clientInfo(req));
    setSessionCookie(res, this.env, audienceOf(user.role), issued);
    return issued.session;
  }

  /** Account-level gates that apply after the password is proven. */
  private async checkAccess(user: UserRow, portal: 'partner' | 'admin', req: Request): Promise<void> {
    if (portal === 'admin') {
      const [profile] = await this.db.select().from(adminProfiles).where(eq(adminProfiles.userId, user.id));
      if (!profile) throw new ForbiddenException({ code: 'NO_ADMIN_PROFILE', message: 'Not an admin account' });
      if (profile.ipAllowlist?.length && !profile.ipAllowlist.includes(req.ip ?? '')) {
        throw new ForbiddenException({ code: 'IP_NOT_ALLOWED', message: 'Sign-in from this network is not allowed' });
      }
      return;
    }
    const [row] = await this.db
      .select({ status: partners.status })
      .from(partnerStaff)
      .innerJoin(partners, eq(partners.id, partnerStaff.partnerId))
      .where(eq(partnerStaff.userId, user.id));
    if (!row) throw new ForbiddenException({ code: 'NO_PARTNER', message: 'This account is not linked to a theater company' });
    if (row.status === 'suspended') {
      throw new ForbiddenException({ code: 'PARTNER_SUSPENDED', message: 'This company is suspended. Contact CineKart support.' });
    }
  }
}
