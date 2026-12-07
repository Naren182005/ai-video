import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { TheaterLayout } from '@cinekart/seat-geometry';
import { partnerStaffRole, partnerStatus, seatType } from './enums';
import { users } from './identity';
import { id, timestamps } from './_shared';

export const partners = pgTable('partners', {
  id: id(),
  legalName: text('legal_name').notNull(),
  brandName: text('brand_name').notNull(),
  gstin: text('gstin'),
  pan: text('pan'),
  status: partnerStatus('status').notNull().default('pending_kyc'),
  /** Razorpay Route linked account for split settlements. */
  razorpayAccountId: text('razorpay_account_id'),
  /** KYC: bank details are collected for payouts. The full account number is AES-GCM encrypted. */
  bankAccountHolder: text('bank_account_holder'),
  bankIfsc: text('bank_ifsc'),
  bankAccountEnc: text('bank_account_enc'),
  bankAccountLast4: text('bank_account_last4'),
  kycSubmittedAt: timestamp('kyc_submitted_at', { withTimezone: true }),
  kycReviewedAt: timestamp('kyc_reviewed_at', { withTimezone: true }),
  kycReviewedBy: uuid('kyc_reviewed_by'),
  /** Shown to the partner after a rejection, or when suspended. */
  statusReason: text('status_reason'),
  /** Platform commission in basis points (e.g. 800 = 8%). Overrides the platform default. */
  commissionBps: integer('commission_bps'),
  ...timestamps,
});

export const partnerStaff = pgTable(
  'partner_staff',
  {
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: partnerStaffRole('role').notNull(),
    /** Null = all cinemas of the partner; otherwise restricted to these. */
    cinemaIds: uuid('cinema_ids').array(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.partnerId, t.userId] })],
);

export const cities = pgTable('cities', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  state: text('state').notNull(),
  /** State code drives tax-rule lookup (e.g. "KA", "MH"). */
  stateCode: text('state_code').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const cinemas = pgTable(
  'cinemas',
  {
    id: id(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    address: text('address').notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    amenities: text('amenities').array().notNull().default([]),
    /** Cancellation policy: hours before showtime refunds are allowed, and refund % in bps. */
    cancelCutoffHours: integer('cancel_cutoff_hours'),
    cancelRefundBps: integer('cancel_refund_bps'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('cinemas_slug_uq').on(t.cityId, t.slug), index('cinemas_partner_idx').on(t.partnerId)],
);

export const screens = pgTable('screens', {
  id: id(),
  cinemaId: uuid('cinema_id')
    .notNull()
    .references(() => cinemas.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** e.g. ["2D","3D","IMAX","DOLBY_ATMOS"] */
  formats: text('formats').array().notNull().default([]),
  /** The currently published layout version. */
  activeLayoutVersion: integer('active_layout_version'),
  /** Minutes reserved between shows for cleaning. */
  cleaningBufferMin: integer('cleaning_buffer_min').notNull().default(15),
  /** Prefilled prices (paise) per seat type when scheduling shows on this screen. */
  defaultPrices: jsonb('default_prices').$type<Record<string, number>>(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

/** Versioned layouts. Shows pin a version so later edits never move sold seats. */
export const screenLayouts = pgTable(
  'screen_layouts',
  {
    screenId: uuid('screen_id')
      .notNull()
      .references(() => screens.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    layout: jsonb('layout').$type<TheaterLayout>().notNull(),
    seatCount: integer('seat_count').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.screenId, t.version] })],
);

/**
 * One row per seat per layout version, with geometry cached from seat-geometry.
 * `seatKey` is the layout's seat id (e.g. "F-10"), stable across versions where the seat is unchanged.
 */
export const seats = pgTable(
  'seats',
  {
    id: id(),
    screenId: uuid('screen_id')
      .notNull()
      .references(() => screens.id, { onDelete: 'cascade' }),
    layoutVersion: integer('layout_version').notNull(),
    seatKey: text('seat_key').notNull(),
    rowLabel: text('row_label').notNull(),
    number: text('number').notNull(),
    type: seatType('type').notNull(),
    x: real('x').notNull(),
    y: real('y').notNull(),
    z: real('z').notNull(),
    viewScore: numeric('view_score', { precision: 4, scale: 1 }).notNull(),
  },
  (t) => [uniqueIndex('seats_layout_key_uq').on(t.screenId, t.layoutVersion, t.seatKey)],
);
