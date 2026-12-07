import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  adminPartnersQuery,
  commissionSchema,
  reasonSchema,
  type AdminPartnerDetail,
  type AdminPartnersQuery,
  type AdminPartnerRow,
  type CommissionInput,
  type Page,
  type PartnerStatus,
  type ReasonInput,
} from '@cinekart/contracts';
import { bookings, bookingSeats, cinemas, cities, partners, partnerStaff, screens, shows, users, type Database } from '@cinekart/db';
import { and, count, eq, gt, ilike, or, sql } from 'drizzle-orm';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { AdminAccess } from '../common/access.guards';
import { Roles } from '../common/auth.decorators';
import { and2, containsPattern, iso, offsetOf, toPage } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../infra/infra.module';

type Action = 'approve' | 'reject' | 'suspend' | 'reactivate';
/** Allowed partner status changes. Anything else is a 409, so a double click or stale tab cannot corrupt state. */
const TRANSITIONS: Record<Action, { from: PartnerStatus; to: PartnerStatus }> = {
  approve: { from: 'under_review', to: 'active' },
  reject: { from: 'under_review', to: 'pending_kyc' },
  suspend: { from: 'active', to: 'suspended' },
  reactivate: { from: 'suspended', to: 'active' },
};

@Roles('admin')
@AdminAccess('ops')
@Controller({ path: 'admin/partners', version: '1' })
export class AdminPartnersController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query(new ZodPipe(adminPartnersQuery)) q: AdminPartnersQuery): Promise<Page<AdminPartnerRow>> {
    const owner = this.db
      .select({ partnerId: partnerStaff.partnerId, name: users.name, email: users.email })
      .from(partnerStaff)
      .innerJoin(users, eq(users.id, partnerStaff.userId))
      .where(eq(partnerStaff.role, 'owner'))
      .as('owner');

    const where = and2([
      q.status ? eq(partners.status, q.status) : undefined,
      q.q
        ? or(ilike(partners.brandName, containsPattern(q.q)), ilike(partners.legalName, containsPattern(q.q)), ilike(owner.email, containsPattern(q.q)))
        : undefined,
    ]);

    const [rows, [total]] = await Promise.all([
      this.db
        .select({
          id: partners.id,
          brandName: partners.brandName,
          legalName: partners.legalName,
          status: partners.status,
          createdAt: partners.createdAt,
          kycSubmittedAt: partners.kycSubmittedAt,
          ownerName: owner.name,
          ownerEmail: owner.email,
          cinemas: sql<number>`(select count(*)::int from ${cinemas} where ${cinemas.partnerId} = ${partners.id})`,
        })
        .from(partners)
        .leftJoin(owner, eq(owner.partnerId, partners.id))
        .where(where)
        // Review queue first: partners waiting on us, oldest submission first.
        .orderBy(sql`(${partners.status} = 'under_review') desc`, sql`${partners.kycSubmittedAt} asc nulls last`, sql`${partners.createdAt} desc`)
        .limit(q.pageSize)
        .offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(partners).leftJoin(owner, eq(owner.partnerId, partners.id)).where(where),
    ]);

    return toPage(
      rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)!, kycSubmittedAt: iso(r.kycSubmittedAt) })),
      total?.n ?? 0,
      q.page,
      q.pageSize,
    );
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<AdminPartnerDetail> {
    return this.load(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    return this.transition(id, 'approve', null, actor);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reasonSchema)) body: ReasonInput, @Actor() actor: ActorInfo) {
    return this.transition(id, 'reject', body.reason, actor);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reasonSchema)) body: ReasonInput, @Actor() actor: ActorInfo) {
    return this.transition(id, 'suspend', body.reason, actor);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    return this.transition(id, 'reactivate', null, actor);
  }

  @Patch(':id/commission')
  async setCommission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(commissionSchema)) body: CommissionInput,
    @Actor() actor: ActorInfo,
  ): Promise<AdminPartnerDetail> {
    const before = await this.row(id);
    await this.db.update(partners).set({ commissionBps: body.commissionBps }).where(eq(partners.id, id));
    await this.audit.log(actor, { action: 'partner.commission', entityType: 'partner', entityId: id, before: { commissionBps: before.commissionBps }, after: body });
    return this.load(id);
  }

  private async row(id: string) {
    const [row] = await this.db.select().from(partners).where(eq(partners.id, id));
    if (!row) throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Partner not found' });
    return row;
  }

  private async transition(id: string, action: Action, reason: string | null, actor: ActorInfo): Promise<AdminPartnerDetail> {
    const rule = TRANSITIONS[action];
    const before = await this.row(id);
    if (action === 'approve' && !before.kycSubmittedAt) throw new BadRequestException({ code: 'KYC_MISSING', message: 'This company has not submitted verification details' });

    // Conditional update: succeeds only if nobody changed the status since we read it.
    const updated = await this.db
      .update(partners)
      .set({
        status: rule.to,
        statusReason: reason,
        ...(action === 'approve' || action === 'reject' ? { kycReviewedAt: new Date(), kycReviewedBy: actor.id } : {}),
      })
      .where(and(eq(partners.id, id), eq(partners.status, rule.from)))
      .returning({ id: partners.id });
    if (!updated.length) {
      throw new ConflictException({ code: 'INVALID_TRANSITION', message: `Cannot ${action} a partner that is ${before.status.replace('_', ' ')}` });
    }
    await this.audit.log(actor, { action: `partner.${action}`, entityType: 'partner', entityId: id, before: { status: before.status }, after: { status: rule.to, reason } });
    return this.load(id);
  }

  private async load(id: string): Promise<AdminPartnerDetail> {
    const p = await this.row(id);
    const [owner] = await this.db
      .select({ name: users.name, email: users.email, phone: users.phone })
      .from(partnerStaff)
      .innerJoin(users, eq(users.id, partnerStaff.userId))
      .where(and(eq(partnerStaff.partnerId, id), eq(partnerStaff.role, 'owner')));
    const cinemaRows = await this.db
      .select({
        id: cinemas.id,
        name: cinemas.name,
        city: cities.name,
        isActive: cinemas.isActive,
        screens: sql<number>`(select count(*)::int from ${screens} where ${screens.cinemaId} = ${cinemas.id})`,
      })
      .from(cinemas)
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(eq(cinemas.partnerId, id));
    const [staff] = await this.db.select({ n: count() }).from(partnerStaff).where(eq(partnerStaff.partnerId, id));
    const [sales] = await this.db
      .select({
        revenue: sql<string>`coalesce(sum(${bookings.ticketSubtotalPaise} + ${bookings.fnbSubtotalPaise}), 0)::bigint`,
        tickets: sql<number>`coalesce(sum((select count(*) from ${bookingSeats} bs where bs.booking_id = ${bookings.id} and bs.status = 'confirmed')), 0)::int`,
      })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(eq(cinemas.partnerId, id), eq(bookings.status, 'confirmed')));
    const [upcoming] = await this.db
      .select({ n: count() })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(eq(cinemas.partnerId, id), gt(shows.startsAt, sql`now()`)));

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
      createdAt: iso(p.createdAt)!,
      owner: owner ?? null,
      cinemas: cinemaRows,
      staffCount: staff?.n ?? 0,
      stats: { revenuePaise: Number(sales?.revenue ?? 0), tickets: sales?.tickets ?? 0, upcomingShows: upcoming?.n ?? 0 },
    };
  }
}
