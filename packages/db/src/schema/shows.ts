import { index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { seatType, showStatus } from './enums';
import { movies } from './catalog';
import { users } from './identity';
import { screens } from './venues';
import { id, timestamps } from './_shared';

/**
 * A screening. Overlapping shows on one screen are prevented by an exclusion constraint
 * over tstzrange(starts_at, ends_at + cleaning buffer), added in a custom migration.
 */
export const shows = pgTable(
  'shows',
  {
    id: id(),
    screenId: uuid('screen_id')
      .notNull()
      .references(() => screens.id),
    movieId: uuid('movie_id')
      .notNull()
      .references(() => movies.id),
    /** Pinned layout version; seat ids for this show come from it. */
    layoutVersion: integer('layout_version').notNull(),
    language: text('language').notNull(),
    format: text('format').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    /** Includes ads/trailers before the film; cleaning buffer is added on top for overlap checks. */
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    /** Cleaning buffer copied from the screen at scheduling time; used by the overlap constraint. */
    bufferMin: integer('buffer_min').notNull().default(15),
    bookingOpensAt: timestamp('booking_opens_at', { withTimezone: true }),
    status: showStatus('status').notNull().default('scheduled'),
    /** Cap for occupancy-based dynamic pricing (bps over base; 0 disables). */
    dynamicPricingCapBps: integer('dynamic_pricing_cap_bps').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('shows_screen_time_idx').on(t.screenId, t.startsAt),
    index('shows_movie_time_idx').on(t.movieId, t.startsAt),
  ],
);

export const showSeatPrices = pgTable(
  'show_seat_prices',
  {
    showId: uuid('show_id')
      .notNull()
      .references(() => shows.id, { onDelete: 'cascade' }),
    seatType: seatType('seat_type').notNull(),
    /** Base ticket price in paise, before tax. */
    pricePaise: integer('price_paise').notNull(),
  },
  (t) => [primaryKey({ columns: [t.showId, t.seatType] })],
);

/** Seats taken out of sale by the theater: house seats, VIP holds, broken seats. */
export const seatBlocks = pgTable(
  'seat_blocks',
  {
    showId: uuid('show_id')
      .notNull()
      .references(() => shows.id, { onDelete: 'cascade' }),
    seatKey: text('seat_key').notNull(),
    reason: text('reason').notNull(),
    blockedBy: uuid('blocked_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.showId, t.seatKey] })],
);
