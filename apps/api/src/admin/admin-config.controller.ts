import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  auditQuery,
  bookingsQuery,
  citySchema,
  cityPatchSchema,
  couponSchema,
  paginationQuery,
  settingValueSchema,
  taxRuleSchema,
  SETTING_KEYS,
  type AuditQuery,
  type AuditRow,
  type BookingRow,
  type BookingsQuery,
  type CityInput,
  type CityRow,
  type CouponInput,
  type CouponRow,
  type Page,
  type PaginationQuery,
  type SettingRow,
  type TaxRuleInput,
  type TaxRuleRow,
} from '@cinekart/contracts';
import { auditLogs, cinemas, cities, couponRedemptions, coupons, taxRules, users, type Database } from '@cinekart/db';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { AdminAccess } from '../common/access.guards';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { Roles } from '../common/auth.decorators';
import { SETTING_DEFS, SettingsService } from '../common/settings.service';
import { and2, containsPattern, iso, offsetOf, orConflict, slugify, toPage } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { BookingsQueryService } from '../bookings/bookings-query.service';
import { DB } from '../infra/infra.module';

const toCoupon = (c: typeof coupons.$inferSelect): CouponRow => ({
  id: c.id,
  code: c.code,
  description: c.description,
  discountType: c.discountType,
  value: c.value,
  maxDiscountPaise: c.maxDiscountPaise,
  minOrderPaise: c.minOrderPaise,
  usageLimit: c.usageLimit,
  perUserLimit: c.perUserLimit,
  usedCount: c.usedCount,
  fundedBy: c.fundedBy,
  startsAt: c.startsAt.toISOString(),
  endsAt: c.endsAt.toISOString(),
  isActive: c.isActive,
});
const toTax = (t: typeof taxRules.$inferSelect): TaxRuleRow => ({
  id: t.id,
  name: t.name,
  appliesTo: t.appliesTo,
  stateCode: t.stateCode,
  minUnitPaise: t.minUnitPaise,
  maxUnitPaise: t.maxUnitPaise,
  rateBps: t.rateBps,
  effectiveFrom: t.effectiveFrom,
  effectiveTo: t.effectiveTo,
});

@Roles('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminConfigController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly bookingsQ: BookingsQueryService,
  ) {}

  // ───────── Cities ─────────

  @AdminAccess('ops')
  @Get('cities')
  async cities(): Promise<CityRow[]> {
    const rows = await this.db
      .select({ c: cities, cinemas: sql<number>`(select count(*)::int from ${cinemas} where ${cinemas.cityId} = ${cities.id})` })
      .from(cities)
      .orderBy(cities.name);
    return rows.map(({ c, cinemas: n }) => ({ id: c.id, slug: c.slug, name: c.name, state: c.state, stateCode: c.stateCode, isActive: c.isActive, cinemas: n }));
  }

  @AdminAccess('ops')
  @Post('cities')
  async createCity(@Body(new ZodPipe(citySchema)) body: CityInput, @Actor() actor: ActorInfo): Promise<CityRow> {
    const [row] = await orConflict(() => this.db.insert(cities).values({ ...body, slug: slugify(body.name) }).returning(), 'CITY_EXISTS', 'This city already exists');
    await this.audit.log(actor, { action: 'city.create', entityType: 'city', entityId: row!.id, after: body });
    return { ...body, id: row!.id, slug: row!.slug, cinemas: 0 };
  }

  @AdminAccess('ops')
  @Patch('cities/:id')
  async updateCity(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(cityPatchSchema)) body: Partial<CityInput>, @Actor() actor: ActorInfo): Promise<{ ok: true }> {
    // The slug is part of public URLs, so renaming a city does not change it.
    const res = await this.db.update(cities).set(body).where(eq(cities.id, id)).returning({ id: cities.id });
    if (!res.length) throw new NotFoundException({ code: 'CITY_NOT_FOUND', message: 'City not found' });
    await this.audit.log(actor, { action: 'city.update', entityType: 'city', entityId: id, after: body });
    return { ok: true };
  }

  // ───────── Tax rules ─────────

  @AdminAccess('finance')
  @Get('tax-rules')
  async taxRules(): Promise<TaxRuleRow[]> {
    const rows = await this.db.select().from(taxRules).orderBy(taxRules.appliesTo, taxRules.stateCode, taxRules.minUnitPaise);
    return rows.map(toTax);
  }

  @AdminAccess('finance')
  @Post('tax-rules')
  async createTax(@Body(new ZodPipe(taxRuleSchema)) body: TaxRuleInput, @Actor() actor: ActorInfo): Promise<TaxRuleRow> {
    this.checkTaxRule(body);
    const [row] = await this.db.insert(taxRules).values({ ...body, stateCode: body.stateCode ?? null, maxUnitPaise: body.maxUnitPaise ?? null, effectiveTo: body.effectiveTo ?? null }).returning();
    await this.audit.log(actor, { action: 'tax.create', entityType: 'tax_rule', entityId: row!.id, after: body });
    return toTax(row!);
  }

  @AdminAccess('finance')
  @Put('tax-rules/:id')
  async updateTax(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(taxRuleSchema)) body: TaxRuleInput, @Actor() actor: ActorInfo): Promise<TaxRuleRow> {
    this.checkTaxRule(body);
    const [before] = await this.db.select().from(taxRules).where(eq(taxRules.id, id));
    if (!before) throw new NotFoundException({ code: 'TAX_RULE_NOT_FOUND', message: 'Tax rule not found' });
    const [row] = await this.db.update(taxRules).set({ ...body, stateCode: body.stateCode ?? null, maxUnitPaise: body.maxUnitPaise ?? null, effectiveTo: body.effectiveTo ?? null }).where(eq(taxRules.id, id)).returning();
    await this.audit.log(actor, { action: 'tax.update', entityType: 'tax_rule', entityId: id, before: toTax(before), after: body });
    return toTax(row!);
  }

  @AdminAccess('finance')
  @Delete('tax-rules/:id')
  @HttpCode(200)
  async deleteTax(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    const [before] = await this.db.delete(taxRules).where(eq(taxRules.id, id)).returning();
    if (!before) throw new NotFoundException({ code: 'TAX_RULE_NOT_FOUND', message: 'Tax rule not found' });
    await this.audit.log(actor, { action: 'tax.delete', entityType: 'tax_rule', entityId: id, before: toTax(before) });
    return { ok: true };
  }

  private checkTaxRule(b: TaxRuleInput): void {
    if (b.maxUnitPaise != null && b.maxUnitPaise < b.minUnitPaise) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Max price must be above min price' });
    if (b.effectiveTo && b.effectiveTo < b.effectiveFrom) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Effective-to must be after effective-from' });
  }

  // ───────── Coupons ─────────

  @AdminAccess('finance')
  @Get('coupons')
  async coupons(@Query(new ZodPipe(paginationQuery)) q: PaginationQuery): Promise<Page<CouponRow>> {
    const where = q.q ? or(ilike(coupons.code, containsPattern(q.q)), ilike(coupons.description, containsPattern(q.q))) : undefined;
    const [rows, [total]] = await Promise.all([
      this.db.select().from(coupons).where(where).orderBy(desc(coupons.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(coupons).where(where),
    ]);
    return toPage(rows.map(toCoupon), total?.n ?? 0, q.page, q.pageSize);
  }

  @AdminAccess('finance')
  @Post('coupons')
  async createCoupon(@Body(new ZodPipe(couponSchema)) body: CouponInput, @Actor() actor: ActorInfo): Promise<CouponRow> {
    const [row] = await orConflict(
      () => this.db.insert(coupons).values({ ...body, startsAt: new Date(body.startsAt), endsAt: new Date(body.endsAt), description: body.description ?? null, maxDiscountPaise: body.maxDiscountPaise ?? null, usageLimit: body.usageLimit ?? null }).returning(),
      'COUPON_EXISTS',
      'A coupon with this code already exists',
    );
    await this.audit.log(actor, { action: 'coupon.create', entityType: 'coupon', entityId: row!.id, after: body });
    return toCoupon(row!);
  }

  @AdminAccess('finance')
  @Put('coupons/:id')
  async updateCoupon(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(couponSchema)) body: CouponInput, @Actor() actor: ActorInfo): Promise<CouponRow> {
    const [before] = await this.db.select().from(coupons).where(eq(coupons.id, id));
    if (!before) throw new NotFoundException({ code: 'COUPON_NOT_FOUND', message: 'Coupon not found' });
    // A code customers already redeemed must not change under them.
    if (before.code !== body.code && before.usedCount > 0) {
      throw new ConflictException({ code: 'COUPON_USED', message: 'This coupon has been used, so its code cannot change. Deactivate it and create a new one.' });
    }
    const [row] = await orConflict(
      () =>
        this.db
          .update(coupons)
          .set({ ...body, startsAt: new Date(body.startsAt), endsAt: new Date(body.endsAt), description: body.description ?? null, maxDiscountPaise: body.maxDiscountPaise ?? null, usageLimit: body.usageLimit ?? null })
          .where(eq(coupons.id, id))
          .returning(),
      'COUPON_EXISTS',
      'A coupon with this code already exists',
    );
    await this.audit.log(actor, { action: 'coupon.update', entityType: 'coupon', entityId: id, before: toCoupon(before), after: body });
    return toCoupon(row!);
  }

  @AdminAccess('finance')
  @Delete('coupons/:id')
  @HttpCode(200)
  async deleteCoupon(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    const [used] = await this.db.select({ n: count() }).from(couponRedemptions).where(eq(couponRedemptions.couponId, id));
    if ((used?.n ?? 0) > 0) throw new ConflictException({ code: 'COUPON_USED', message: 'This coupon has been redeemed. Deactivate it instead of deleting it.' });
    const [row] = await this.db.delete(coupons).where(eq(coupons.id, id)).returning();
    if (!row) throw new NotFoundException({ code: 'COUPON_NOT_FOUND', message: 'Coupon not found' });
    await this.audit.log(actor, { action: 'coupon.delete', entityType: 'coupon', entityId: id, before: toCoupon(row) });
    return { ok: true };
  }

  // ───────── Platform settings ─────────

  @AdminAccess('finance')
  @Get('settings')
  getSettings(): Promise<SettingRow[]> {
    return this.settings.all();
  }

  @AdminAccess('finance')
  @Put('settings/:key')
  async setSetting(@Param('key') key: string, @Body(new ZodPipe(settingValueSchema)) body: { value: number }, @Actor() actor: ActorInfo): Promise<SettingRow[]> {
    if (!(SETTING_KEYS as readonly string[]).includes(key)) throw new NotFoundException({ code: 'SETTING_NOT_FOUND', message: 'Unknown setting' });
    const k = key as SettingRow['key'];
    const def = SETTING_DEFS[k];
    if (body.value < def.min || body.value > def.max) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: `${def.label} must be between ${def.min} and ${def.max}` });
    }
    const before = await this.settings.get(k);
    await this.settings.set(k, body.value, actor.id);
    await this.audit.log(actor, { action: 'setting.update', entityType: 'setting', entityId: k, before: { value: before }, after: { value: body.value } });
    return this.settings.all();
  }

  // ───────── Bookings lookup & audit ─────────

  @AdminAccess('ops', 'finance', 'support')
  @Get('bookings')
  bookings(@Query(new ZodPipe(bookingsQuery)) q: BookingsQuery): Promise<Page<BookingRow>> {
    return this.bookingsQ.list(q);
  }

  @AdminAccess('ops', 'finance')
  @Get('audit')
  async auditLog(@Query(new ZodPipe(auditQuery)) q: AuditQuery): Promise<Page<AuditRow>> {
    const where = and2([
      q.entityType ? eq(auditLogs.entityType, q.entityType) : undefined,
      q.actorId ? eq(auditLogs.actorId, q.actorId) : undefined,
      q.q ? or(ilike(auditLogs.action, containsPattern(q.q)), ilike(auditLogs.entityId, containsPattern(q.q))) : undefined,
    ]);
    const [rows, [total]] = await Promise.all([
      this.db
        .select({ log: auditLogs, actorName: users.name })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorId))
        .where(where)
        .orderBy(desc(auditLogs.id))
        .limit(q.pageSize)
        .offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(auditLogs).where(where),
    ]);
    return toPage(
      rows.map(({ log, actorName }) => ({
        id: log.id,
        createdAt: log.createdAt.toISOString(),
        actorName,
        actorRole: log.actorRole,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        summary: log.after ?? log.before ?? null,
        ip: log.ip,
      })),
      total?.n ?? 0,
      q.page,
      q.pageSize,
    );
  }
}
