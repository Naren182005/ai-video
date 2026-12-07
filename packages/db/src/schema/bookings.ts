import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  bookingChannel,
  bookingSeatStatus,
  bookingStatus,
  paymentStatus,
  refundStatus,
  seatType,
} from './enums';
import { users } from './identity';
import { shows } from './shows';
import { id, timestamps } from './_shared';

export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    /** Short human code printed on tickets, e.g. "CK7Q4M2X". */
    code: text('code').notNull(),
    userId: uuid('user_id').references(() => users.id),
    showId: uuid('show_id')
      .notNull()
      .references(() => shows.id),
    status: bookingStatus('status').notNull().default('pending_payment'),
    channel: bookingChannel('channel').notNull().default('web'),
    /** Redis hold that reserved the seats. */
    holdId: text('hold_id').notNull(),
    ticketSubtotalPaise: integer('ticket_subtotal_paise').notNull(),
    fnbSubtotalPaise: integer('fnb_subtotal_paise').notNull().default(0),
    convenienceFeePaise: integer('convenience_fee_paise').notNull().default(0),
    discountPaise: integer('discount_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull(),
    totalPaise: integer('total_paise').notNull(),
    /** Line-item tax breakdown (CGST/SGST/IGST per component) for the invoice. */
    taxBreakdown: jsonb('tax_breakdown').notNull(),
    couponCode: text('coupon_code'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('bookings_code_uq').on(t.code),
    uniqueIndex('bookings_hold_uq').on(t.holdId),
    index('bookings_user_idx').on(t.userId, t.createdAt),
    index('bookings_show_idx').on(t.showId),
    index('bookings_pending_expiry_idx').on(t.expiresAt).where(sql`status = 'pending_payment'`),
  ],
);

export const bookingSeats = pgTable(
  'booking_seats',
  {
    id: id(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    showId: uuid('show_id')
      .notNull()
      .references(() => shows.id),
    seatKey: text('seat_key').notNull(),
    seatType: seatType('seat_type').notNull(),
    pricePaise: integer('price_paise').notNull(),
    status: bookingSeatStatus('status').notNull().default('pending'),
  },
  (t) => [
    // The last line of defence against double-booking, whatever happens in Redis.
    uniqueIndex('booking_seats_live_uq')
      .on(t.showId, t.seatKey)
      .where(sql`status in ('pending', 'confirmed')`),
    index('booking_seats_booking_idx').on(t.bookingId),
  ],
);

/** Append-only state-machine history for every booking. */
export const bookingEvents = pgTable(
  'booking_events',
  {
    id: id(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    fromStatus: bookingStatus('from_status'),
    toStatus: bookingStatus('to_status').notNull(),
    reason: text('reason'),
    actorId: uuid('actor_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('booking_events_booking_idx').on(t.bookingId)],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id),
    provider: text('provider').notNull().default('razorpay'),
    providerOrderId: text('provider_order_id').notNull(),
    providerPaymentId: text('provider_payment_id'),
    method: text('method'), // upi | card | netbanking | wallet
    amountPaise: integer('amount_paise').notNull(),
    status: paymentStatus('status').notNull().default('created'),
    failureReason: text('failure_reason'),
    raw: jsonb('raw'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('payments_order_uq').on(t.providerOrderId),
    uniqueIndex('payments_payment_uq').on(t.providerPaymentId),
    index('payments_booking_idx').on(t.bookingId),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: id(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id),
    providerRefundId: text('provider_refund_id'),
    amountPaise: integer('amount_paise').notNull(),
    status: refundStatus('status').notNull().default('requested'),
    /** customer_cancel | show_cancelled | late_capture | admin */
    reason: text('reason').notNull(),
    requestedBy: uuid('requested_by'),
    ...timestamps,
  },
  (t) => [uniqueIndex('refunds_provider_uq').on(t.providerRefundId)],
);

/** Every inbound webhook, deduplicated by provider event id. */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: id(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    error: text('error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('webhook_events_uq').on(t.provider, t.eventId)],
);
