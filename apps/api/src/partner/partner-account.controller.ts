import { Body, ConflictException, Controller, Get, Header, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import {
  bookingsQuery,
  createStaffSchema,
  kycSchema,
  patchStaffSchema,
  type BookingRow,
  type BookingsQuery,
  type CreateStaffInput,
  type KycInput,
  type Page,
  type PartnerProfile,
  type PatchStaffInput,
  type StaffCreated,
  type StaffRow,
} from '@cinekart/contracts';
import { cinemas, partners, partnerStaff, refreshTokens, users, type Database } from '@cinekart/db';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { PartnerAccess, PartnerCtx, type PartnerContext } from '../common/access.guards';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { Roles } from '../common/auth.decorators';
import { encryptString } from '../common/crypto-box';
import { iso, orConflict } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { PasswordService } from '../auth/password.service';
import { BookingsQueryService } from '../bookings/bookings-query.service';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';

@Roles('partner_staff')
@Controller({ path: 'partner', version: '1' })
export class PartnerAccountController {
  private readonly key: Buffer;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) env: Env,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly bookingsQ: BookingsQueryService,
  ) {
    this.key = Buffer.from(env.TOTP_ENC_KEY, 'base64');
  }

  // ───────── Company profile & KYC ─────────

  @PartnerAccess()
  @Get('profile')
  profile(@PartnerCtx() ctx: PartnerContext): Promise<PartnerProfile> {
    return this.loadProfile(ctx.partnerId);
  }

  /** Owner submits verification details. Re-submitting is allowed only while verification is pending or was rejected. */
  @PartnerAccess('owner')
  @Post('kyc')
  @HttpCode(200)
  async submitKyc(@PartnerCtx() ctx: PartnerContext, @Body(new ZodPipe(kycSchema)) body: KycInput, @Actor() actor: ActorInfo): Promise<PartnerProfile> {
    const res = await this.db
      .update(partners)
      .set({
        gstin: body.gstin,
        pan: body.pan,
        bankAccountHolder: body.bankAccountHolder,
        bankIfsc: body.bankIfsc,
        // The full number is stored encrypted and never returned; only the last four digits are shown back.
        bankAccountEnc: encryptString(this.key, body.bankAccountNumber),
        bankAccountLast4: body.bankAccountNumber.slice(-4),
        kycSubmittedAt: new Date(),
        status: 'under_review',
        statusReason: null,
      })
      .where(and(eq(partners.id, ctx.partnerId), eq(partners.status, 'pending_kyc')))
      .returning({ id: partners.id });
    if (!res.length) {
      throw new ConflictException({ code: 'KYC_LOCKED', message: ctx.partnerStatus === 'under_review' ? 'Your details are already under review' : 'Verification details can only be changed while verification is pending' });
    }
    await this.audit.log(actor, { action: 'partner.kyc_submit', entityType: 'partner', entityId: ctx.partnerId, after: { gstin: body.gstin, pan: body.pan, ifsc: body.bankIfsc } });
    return this.loadProfile(ctx.partnerId);
  }

  private async loadProfile(id: string): Promise<PartnerProfile> {
    const [p] = await this.db.select().from(partners).where(eq(partners.id, id));
    if (!p) throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Company not found' });
    return {
      id: p.id,
      brandName: p.brandName,
      legalName: p.legalName,
      status: p.status,
      statusReason: p.statusReason,
      gstin: p.gstin,
      pan: p.pan,
      bankAccountHolder: p.bankAccountHolder,
      bankIfsc: p.bankIfsc,
      bankAccountLast4: p.bankAccountLast4,
      kycSubmittedAt: iso(p.kycSubmittedAt),
      commissionBps: p.commissionBps,
    };
  }

  // ───────── Staff (owner only) ─────────

  @PartnerAccess('owner')
  @Get('staff')
  async staff(@PartnerCtx() ctx: PartnerContext): Promise<StaffRow[]> {
    const rows = await this.db
      .select({ userId: users.id, name: users.name, email: users.email, role: partnerStaff.role, cinemaIds: partnerStaff.cinemaIds, status: users.status, totp: users.totpSecretEnc, lastLoginAt: users.lastLoginAt })
      .from(partnerStaff)
      .innerJoin(users, eq(users.id, partnerStaff.userId))
      .where(eq(partnerStaff.partnerId, ctx.partnerId))
      .orderBy(partnerStaff.createdAt);
    return rows.map((r) => ({ userId: r.userId, name: r.name, email: r.email, role: r.role, cinemaIds: r.cinemaIds, active: r.status === 'active', totpEnabled: r.totp !== null, lastLoginAt: iso(r.lastLoginAt) }));
  }

  @PartnerAccess('owner')
  @Post('staff')
  async createStaff(@PartnerCtx() ctx: PartnerContext, @Body(new ZodPipe(createStaffSchema)) body: CreateStaffInput, @Actor() actor: ActorInfo): Promise<StaffCreated> {
    await this.assertCinemas(ctx, body.cinemaIds);
    const password = randomBytes(12).toString('base64url');
    const passwordHash = await this.passwords.hash(password);
    const userId = await orConflict(
      () =>
        this.db.transaction(async (tx) => {
          const [u] = await tx.insert(users).values({ role: 'partner_staff', email: body.email, name: body.name, passwordHash, passwordMustChange: true }).returning({ id: users.id });
          await tx.insert(partnerStaff).values({ partnerId: ctx.partnerId, userId: u!.id, role: body.role, cinemaIds: body.cinemaIds.length ? body.cinemaIds : null });
          return u!.id;
        }),
      'EMAIL_TAKEN',
      'An account with this email already exists',
    );
    await this.audit.log(actor, { action: 'staff.create', entityType: 'staff', entityId: userId, after: { email: body.email, role: body.role, cinemaIds: body.cinemaIds } });
    return { staff: { userId, name: body.name, email: body.email, role: body.role, cinemaIds: body.cinemaIds.length ? body.cinemaIds : null, active: true, totpEnabled: false, lastLoginAt: null }, temporaryPassword: password };
  }

  @PartnerAccess('owner')
  @Patch('staff/:userId')
  async patchStaff(@PartnerCtx() ctx: PartnerContext, @Param('userId', ParseUUIDPipe) userId: string, @Body(new ZodPipe(patchStaffSchema)) body: PatchStaffInput, @Actor() actor: ActorInfo): Promise<StaffRow[]> {
    const [member] = await this.db.select().from(partnerStaff).where(and(eq(partnerStaff.partnerId, ctx.partnerId), eq(partnerStaff.userId, userId)));
    if (!member) throw new NotFoundException({ code: 'STAFF_NOT_FOUND', message: 'Team member not found' });
    // The owner is the company's one root account; it can't be demoted or disabled from here.
    if (member.role === 'owner') throw new ConflictException({ code: 'OWNER_PROTECTED', message: 'The owner account cannot be changed here' });
    if (body.cinemaIds) await this.assertCinemas(ctx, body.cinemaIds);

    await this.db.transaction(async (tx) => {
      const set: Partial<typeof partnerStaff.$inferInsert> = {};
      if (body.role) set.role = body.role;
      if (body.cinemaIds) set.cinemaIds = body.cinemaIds.length ? body.cinemaIds : null;
      if (Object.keys(set).length) await tx.update(partnerStaff).set(set).where(and(eq(partnerStaff.partnerId, ctx.partnerId), eq(partnerStaff.userId, userId)));
      if (body.active !== undefined) {
        await tx.update(users).set({ status: body.active ? 'active' : 'blocked' }).where(eq(users.id, userId));
        if (!body.active) await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, userId));
      }
    });
    await this.audit.log(actor, { action: 'staff.update', entityType: 'staff', entityId: userId, before: { role: member.role }, after: body });
    return this.staff(ctx);
  }

  /** Staff can only be limited to cinemas the company owns. */
  private async assertCinemas(ctx: PartnerContext, ids: string[]): Promise<void> {
    if (!ids.length) return;
    const own = await this.db.select({ id: cinemas.id }).from(cinemas).where(and(eq(cinemas.partnerId, ctx.partnerId), inArray(cinemas.id, ids)));
    if (own.length !== new Set(ids).size) throw new NotFoundException({ code: 'CINEMA_NOT_FOUND', message: 'One of the chosen cinemas was not found' });
  }

  // ───────── Bookings ─────────

  @PartnerAccess('manager', 'cashier')
  @Get('bookings')
  bookings(@PartnerCtx() ctx: PartnerContext, @Query(new ZodPipe(bookingsQuery)) q: BookingsQuery): Promise<Page<BookingRow>> {
    return this.bookingsQ.list(q, { partnerId: ctx.partnerId, cinemaIds: ctx.cinemaIds });
  }

  @PartnerAccess('manager')
  @Get('bookings/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="bookings.csv"')
  @Header('Cache-Control', 'no-store')
  async export(@PartnerCtx() ctx: PartnerContext, @Query(new ZodPipe(bookingsQuery)) q: BookingsQuery, @Actor() actor: ActorInfo): Promise<StreamableFile> {
    const csv = await this.bookingsQ.csv(q, { partnerId: ctx.partnerId, cinemaIds: ctx.cinemaIds });
    await this.audit.log(actor, { action: 'bookings.export', entityType: 'bookings', after: { from: q.from, to: q.to, status: q.status } });
    // BOM so Excel opens UTF-8 correctly.
    return new StreamableFile(Buffer.from(`﻿${csv}`, 'utf8'));
  }
}
