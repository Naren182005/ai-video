import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { discountType, settlementStatus, taxAppliesTo } from './enums';
import { bookings } from './bookings';
import { movies, people } from './catalog';
import { users } from './identity';
import { cinemas, partners } from './venues';
import { id, timestamps } from './_shared';

export const coupons = pgTable(
  'coupons',
  {
    id: id(),
    code: text('code').notNull(),
    description: text('description'),
    discountType: discountType('discount_type').notNull(),
    /** Paise for flat discounts, bps for percent discounts. */
    value: integer('value').notNull(),
    maxDiscountPaise: integer('max_discount_paise'),
    minOrderPaise: integer('min_order_paise').notNull().default(0),
    usageLimit: integer('usage_limit'),
    perUserLimit: integer('per_user_limit').notNull().default(1),
    usedCount: integer('used_count').notNull().default(0),
    /** Optional targeting: cities, cinemas, movies, card BINs, payment methods. */
    rules: jsonb('rules'),
    /** Who funds the discount (platform | partner) — matters for settlement. */
    fundedBy: text('funded_by').notNull().default('platform'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('coupons_code_uq').on(t.code)],
);

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => coupons.id),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id),
    userId: uuid('user_id').references(() => users.id),
    discountPaise: integer('discount_paise').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.couponId, t.bookingId] }), index('coupon_redemptions_user_idx').on(t.couponId, t.userId)],
);

export const fnbItems = pgTable('fnb_items', {
  id: id(),
  cinemaId: uuid('cinema_id')
    .notNull()
    .references(() => cinemas.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  imageKey: text('image_key'),
  pricePaise: integer('price_paise').notNull(),
  isVeg: boolean('is_veg').notNull().default(true),
  isAvailable: boolean('is_available').notNull().default(true),
  ...timestamps,
});

export const bookingFnb = pgTable(
  'booking_fnb',
  {
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    fnbItemId: uuid('fnb_item_id')
      .notNull()
      .references(() => fnbItems.id),
    quantity: smallint('quantity').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.fnbItemId] })],
);

/**
 * Table-driven taxes, never hard-coded. A rule applies when the unit price falls in
 * [minUnitPaise, maxUnitPaise] (e.g. cinema GST 12% up to ₹100, 18% above) for its state and dates.
 * Rates must be confirmed by a chartered accountant before launch.
 */
export const taxRules = pgTable(
  'tax_rules',
  {
    id: id(),
    name: text('name').notNull(),
    appliesTo: taxAppliesTo('applies_to').notNull(),
    /** Null = all states. */
    stateCode: text('state_code'),
    minUnitPaise: integer('min_unit_paise').notNull().default(0),
    maxUnitPaise: integer('max_unit_paise'),
    rateBps: integer('rate_bps').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
  },
  (t) => [index('tax_rules_lookup_idx').on(t.appliesTo, t.stateCode)],
);

export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    movieId: uuid('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Only users with a checked-in booking may review ("verified watcher"). */
    bookingId: uuid('booking_id').references(() => bookings.id),
    rating: smallint('rating').notNull(),
    body: text('body'),
    /** The text hides behind a "spoiler" cover until the reader opts in. */
    spoiler: boolean('spoiler').notNull().default(false),
    helpfulCount: integer('helpful_count').notNull().default(0),
    reportCount: integer('report_count').notNull().default(0),
    isHidden: boolean('is_hidden').notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex('reviews_user_movie_uq').on(t.userId, t.movieId), index('reviews_movie_idx').on(t.movieId, t.createdAt)],
);

/** Fans can rate and comment on cast and crew too. One per user per person. */
export const personReviews = pgTable(
  'person_reviews',
  {
    id: id(),
    personId: uuid('person_id').notNull().references(() => people.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    rating: smallint('rating').notNull(),
    body: text('body'),
    ...timestamps,
  },
  (t) => [uniqueIndex('person_reviews_user_person_uq').on(t.userId, t.personId), index('person_reviews_person_idx').on(t.personId, t.createdAt)],
);

/** One "helpful" vote per user per review. */
export const reviewVotes = pgTable(
  'review_votes',
  {
    reviewId: uuid('review_id').notNull().references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })],
);

/** One report per user per review; enough reports hide the review for moderation. */
export const reviewReports = pgTable(
  'review_reports',
  {
    reviewId: uuid('review_id').notNull().references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })],
);

/** "Remind me" for coming-soon films and the saved list for now-showing ones. */
export const watchlist = pgTable(
  'watchlist',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    movieId: uuid('movie_id').notNull().references(() => movies.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.movieId] })],
);

export const settlements = pgTable(
  'settlements',
  {
    id: id(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    grossPaise: integer('gross_paise').notNull(),
    commissionPaise: integer('commission_paise').notNull(),
    refundsPaise: integer('refunds_paise').notNull(),
    netPayablePaise: integer('net_payable_paise').notNull(),
    status: settlementStatus('status').notNull().default('pending'),
    providerTransferId: text('provider_transfer_id'),
    ...timestamps,
  },
  (t) => [uniqueIndex('settlements_period_uq').on(t.partnerId, t.periodStart, t.periodEnd)],
);
