import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { checkoutSelectionSchema, demoPaymentSchema, type CheckoutQuote, type CheckoutSelection, type DemoPaymentInput, type DemoReceipt, type FnbItem } from '@cinekart/contracts';
import { bookingEvents, bookingFnb, bookings, bookingSeats, cinemas, couponRedemptions, coupons, fnbItems, payments, refunds, screens, seats, shows, showSeatPrices, type Database } from '@cinekart/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';
import { BookingsQueryService } from './bookings-query.service';
import { InventoryService } from '../inventory/inventory.service';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

@Controller({ version: '1' })
export class DemoPaymentController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly queries: BookingsQueryService,
    private readonly inventory: InventoryService,
  ) {}

  @Roles('customer')
  @Get('account/bookings')
  history(@CurrentUser() user: RequestUser) {
    return this.queries.forCustomer(user.id);
  }

  /** Snacks the show's cinema sells. */
  @Public()
  @Get('shows/:id/extras')
  async extras(@Param('id', ParseUUIDPipe) id: string): Promise<{ fnb: FnbItem[] }> {
    const rows = await this.db
      .select({ id: fnbItems.id, name: fnbItems.name, description: fnbItems.description, pricePaise: fnbItems.pricePaise, isVeg: fnbItems.isVeg })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(fnbItems, and(eq(fnbItems.cinemaId, screens.cinemaId), eq(fnbItems.isAvailable, true)))
      .where(eq(shows.id, id))
      .orderBy(fnbItems.name);
    return { fnb: rows };
  }

  /** Prices a selection on the server. The same function backs payment, so the quote can never disagree with the charge. */
  private async price(db: Database | Tx, showId: string, sel: CheckoutSelection, userId: string) {
    const [show] = await db.select().from(shows).where(eq(shows.id, showId));
    if (!show) throw new NotFoundException('Show not found');
    const lines = await db
      .select({ seatKey: seats.seatKey, seatType: seats.type, pricePaise: showSeatPrices.pricePaise })
      .from(seats)
      .innerJoin(showSeatPrices, and(eq(showSeatPrices.showId, showId), eq(showSeatPrices.seatType, seats.type)))
      .where(and(eq(seats.screenId, show.screenId), eq(seats.layoutVersion, show.layoutVersion), inArray(seats.seatKey, sel.seatKeys)));
    if (lines.length !== sel.seatKeys.length) throw new BadRequestException('Choose priced seats from this show.');
    const ticketPaise = lines.reduce((n, l) => n + l.pricePaise, 0);

    const [screen] = await db.select({ cinemaId: screens.cinemaId }).from(screens).where(eq(screens.id, show.screenId));
    const wanted = new Map(sel.fnb.map((f) => [f.itemId, f.qty]));
    const items = wanted.size ? await db.select().from(fnbItems).where(and(inArray(fnbItems.id, [...wanted.keys()]), eq(fnbItems.cinemaId, screen!.cinemaId), eq(fnbItems.isAvailable, true))) : [];
    if (items.length !== wanted.size) throw new BadRequestException('One of the snacks is not sold at this cinema.');
    const fnbRows = items.map((i) => ({ item: i, qty: wanted.get(i.id)! }));
    const fnbPaise = fnbRows.reduce((n, r) => n + r.item.pricePaise * r.qty, 0);

    let discountPaise = 0;
    let coupon: CheckoutQuote['coupon'] = null;
    let couponRow: typeof coupons.$inferSelect | null = null;
    if (sel.couponCode) {
      const code = sel.couponCode;
      const fail = (message: string) => (coupon = { code, ok: false, message });
      const [c] = await db.select().from(coupons).where(eq(coupons.code, code));
      const now = new Date();
      if (!c || !c.isActive || c.startsAt > now || c.endsAt <= now) fail('This code is not valid.');
      else if (c.usageLimit != null && c.usedCount >= c.usageLimit) fail('This offer has been fully claimed.');
      else if (ticketPaise + fnbPaise < c.minOrderPaise) fail(`Add ₹${Math.ceil((c.minOrderPaise - ticketPaise - fnbPaise) / 100)} more to use this code.`);
      else {
        const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(couponRedemptions).where(and(eq(couponRedemptions.couponId, c.id), eq(couponRedemptions.userId, userId)));
        if ((used?.n ?? 0) >= c.perUserLimit) fail('You have already used this code.');
        else {
          const base = ticketPaise + fnbPaise;
          const raw = c.discountType === 'percent' ? Math.round((base * c.value) / 10000) : c.value;
          discountPaise = Math.min(base, c.maxDiscountPaise ? Math.min(raw, c.maxDiscountPaise) : raw);
          couponRow = c;
          coupon = { code, ok: true, message: `${code} applied: you save ₹${(discountPaise / 100).toFixed(0)}` };
        }
      }
    }
    return { show, lines, ticketPaise, fnbRows, fnbPaise, discountPaise, coupon, couponRow, totalPaise: ticketPaise + fnbPaise - discountPaise };
  }

  @Roles('customer')
  @Post('shows/:id/quote')
  @HttpCode(200)
  async quote(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser, @Body(new ZodPipe(checkoutSelectionSchema)) body: CheckoutSelection): Promise<CheckoutQuote> {
    const p = await this.price(this.db, id, body, user.id);
    return { ticketPaise: p.ticketPaise, fnbPaise: p.fnbPaise, discountPaise: p.discountPaise, totalPaise: p.totalPaise, coupon: p.coupon };
  }

  @Roles('customer')
  @Post('shows/:id/demo-payment')
  async pay(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser, @Body(new ZodPipe(demoPaymentSchema)) body: DemoPaymentInput): Promise<DemoReceipt> {
    if (!this.env.DEMO_CHECKOUT) throw new NotFoundException();
    return this.db.transaction(async (tx) => {
      const [show] = await tx.select().from(shows).where(eq(shows.id, id)).for('update');
      if (!show) throw new NotFoundException('Show not found');
      const holdId = ['demo', user.id, id, body.requestId].join('/');
      const [existing] = await tx.select().from(bookings).where(eq(bookings.holdId, holdId));
      if (existing) {
        if (existing.totalPaise !== body.expectedTotalPaise) throw new ConflictException('This payment reference belongs to a different selection.');
        return { code: existing.code, totalPaise: existing.totalPaise };
      }

      const now = new Date();
      if (show.status !== 'on_sale' || show.startsAt <= now || (show.bookingOpensAt && show.bookingOpensAt > now)) throw new ConflictException('Booking is closed for this show.');
      const p = await this.price(tx, id, body, user.id);
      if (body.couponCode && !p.coupon?.ok) throw new ConflictException(p.coupon?.message ?? 'This code is not valid.');
      if (p.totalPaise !== body.expectedTotalPaise) throw new ConflictException('The price changed. Review your total and try again.');
      const unavailable = await this.inventory.unavailableSeats(id, body.seatKeys, tx);
      if (body.seatKeys.some((key) => unavailable[key])) throw new ConflictException('One or more seats are taken. Choose another seat.');

      const [booking] = await tx
        .insert(bookings)
        .values({
          code: 'CK' + randomBytes(5).toString('hex').toUpperCase().slice(0, 8), userId: user.id, showId: id, status: 'confirmed', holdId,
          ticketSubtotalPaise: p.ticketPaise, fnbSubtotalPaise: p.fnbPaise, discountPaise: p.discountPaise, couponCode: p.coupon?.ok ? p.coupon.code : null,
          taxPaise: 0, totalPaise: p.totalPaise, taxBreakdown: { demo: true }, expiresAt: now, confirmedAt: now,
        })
        .returning({ id: bookings.id, code: bookings.code });
      await tx.insert(bookingSeats).values(p.lines.map((line) => ({ ...line, bookingId: booking!.id, showId: id, status: 'confirmed' as const })));
      if (p.fnbRows.length) await tx.insert(bookingFnb).values(p.fnbRows.map((r) => ({ bookingId: booking!.id, fnbItemId: r.item.id, quantity: r.qty, unitPricePaise: r.item.pricePaise })));
      if (p.couponRow) {
        await tx.insert(couponRedemptions).values({ couponId: p.couponRow.id, bookingId: booking!.id, userId: user.id, discountPaise: p.discountPaise });
        await tx.update(coupons).set({ usedCount: sql`${coupons.usedCount} + 1` }).where(eq(coupons.id, p.couponRow.id));
      }
      await tx.insert(payments).values({ bookingId: booking!.id, provider: 'demo', method: 'simulated', status: 'captured', providerOrderId: holdId, providerPaymentId: booking!.code, amountPaise: p.totalPaise });
      await tx.insert(bookingEvents).values({ bookingId: booking!.id, toStatus: 'confirmed', actorId: user.id, reason: 'demo_payment' });
      return { code: booking!.code, totalPaise: p.totalPaise };
    });
  }

  /** Cancel before the cinema's cut-off and get its refund share back (simulated). */
  @Roles('customer')
  @Post('account/bookings/:id/cancel')
  @HttpCode(200)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser): Promise<{ refundPaise: number }> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ b: bookings, startsAt: shows.startsAt, cutoff: cinemas.cancelCutoffHours, bps: cinemas.cancelRefundBps })
        .from(bookings)
        .innerJoin(shows, eq(shows.id, bookings.showId))
        .innerJoin(screens, eq(screens.id, shows.screenId))
        .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
        .where(and(eq(bookings.id, id), eq(bookings.userId, user.id)))
        .for('update', { of: bookings });
      if (!row) throw new NotFoundException('Booking not found');
      if (row.b.status !== 'confirmed') throw new ConflictException('This booking can no longer be cancelled.');
      const cutoffMs = (row.cutoff ?? 2) * 3_600_000;
      if (row.startsAt.getTime() - Date.now() < cutoffMs) throw new ForbiddenException(`Cancellations close ${row.cutoff ?? 2} hours before the show.`);
      const refundPaise = Math.round((row.b.totalPaise * (row.bps ?? 10000)) / 10000);
      await tx.update(bookings).set({ status: refundPaise > 0 ? 'refunded' : 'cancelled' }).where(eq(bookings.id, id));
      await tx.update(bookingSeats).set({ status: 'released' }).where(eq(bookingSeats.bookingId, id));
      const [pay] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.bookingId, id));
      if (pay && refundPaise > 0) await tx.insert(refunds).values({ paymentId: pay.id, amountPaise: refundPaise, status: 'processed', reason: 'customer_cancel', requestedBy: user.id });
      await tx.insert(bookingEvents).values({ bookingId: id, fromStatus: 'confirmed', toStatus: refundPaise > 0 ? 'refunded' : 'cancelled', actorId: user.id, reason: 'customer_cancel' });
      return { refundPaise };
    });
  }
}
