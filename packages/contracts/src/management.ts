/**
 * Contracts for the admin and partner portals: request schemas (validated server-side) and response shapes.
 * Money is always integer paise. Dates are ISO strings; "date" fields are IST calendar days (YYYY-MM-DD).
 */
import type { SeatType, TheaterLayout } from '@cinekart/seat-geometry';
import { z } from 'zod';
import type { AdminRole, PartnerStaffRole, PartnerStatus } from './index';

// ───────────────────────── Shared ─────────────────────────

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuery>;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const reason = z.object({ reason: z.string().trim().min(3, 'Give a short reason').max(500) });
export const reasonSchema = reason;
export type ReasonInput = z.infer<typeof reason>;

export const SEAT_TYPES = ['standard', 'premium', 'recliner', 'couple', 'wheelchair', 'companion'] as const;
export const seatTypeSchema = z.enum(SEAT_TYPES);

/** Ticket prices: ₹10 – ₹5,000 per seat, in paise. */
export const pricePaise = z.number().int().min(1_000, 'Minimum price is ₹10').max(500_000, 'Maximum price is ₹5,000');
export const pricesSchema = z.record(seatTypeSchema, pricePaise);
export type SeatPrices = Partial<Record<SeatType, number>>;

export const rangeQuery = z.object({ range: z.coerce.number().int().refine((n) => [7, 30, 90].includes(n), 'range must be 7, 30 or 90').default(30) });
export type RangeQuery = z.infer<typeof rangeQuery>;

// ───────────────────────── Metrics ─────────────────────────

export interface DailyPoint {
  date: string;
  revenuePaise: number;
  tickets: number;
  bookings: number;
}
export interface MovieStat {
  movieId: string;
  title: string;
  revenuePaise: number;
  tickets: number;
}
export interface PartnerMetrics {
  range: number;
  kpis: {
    revenuePaise: number;
    tickets: number;
    bookings: number;
    avgTicketPaise: number;
    /** 0..1 — seats sold ÷ seats offered, across shows that started in the range. */
    occupancy: number;
    showsHeld: number;
    cancelledBookings: number;
  };
  /** Same KPIs for the previous equal-length period, to show change. */
  previous: { revenuePaise: number; tickets: number; bookings: number; occupancy: number };
  daily: DailyPoint[];
  topMovies: MovieStat[];
  byScreen: { screenId: string; name: string; cinemaName: string; tickets: number; occupancy: number; revenuePaise: number }[];
  /** Occupancy by weekday (0=Mon) × time band (morning, afternoon, evening, night), 0..1 or null with no shows. */
  heatmap: (number | null)[][];
  upcoming: { showId: string; startsAt: string; movie: string; screen: string; cinema: string; sold: number; capacity: number }[];
  counts: { cinemas: number; screens: number; upcomingShows: number };
}

export interface AdminMetrics {
  range: number;
  kpis: {
    gmvPaise: number;
    commissionPaise: number;
    tickets: number;
    bookings: number;
    newCustomers: number;
    activePartners: number;
    partnersAwaitingReview: number;
    movies: number;
  };
  previous: { gmvPaise: number; tickets: number; bookings: number; newCustomers: number };
  daily: DailyPoint[];
  topMovies: MovieStat[];
  topPartners: { partnerId: string; name: string; revenuePaise: number; tickets: number }[];
  topCities: { city: string; revenuePaise: number; tickets: number }[];
}

// ───────────────────────── Partner KYC / profile ─────────────────────────

const gstin = z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN');
const pan = z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN, like ABCDE1234F');
export const kycSchema = z.object({
  gstin,
  pan,
  bankAccountHolder: z.string().trim().min(2).max(100),
  bankIfsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC, like HDFC0001234'),
  bankAccountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Account number is 9–18 digits'),
});
export type KycInput = z.infer<typeof kycSchema>;

export interface PartnerProfile {
  id: string;
  brandName: string;
  legalName: string;
  status: PartnerStatus;
  statusReason: string | null;
  gstin: string | null;
  pan: string | null;
  bankAccountHolder: string | null;
  bankIfsc: string | null;
  /** Only the last four digits ever leave the server. */
  bankAccountLast4: string | null;
  kycSubmittedAt: string | null;
  commissionBps: number | null;
}

// ───────────────────────── Cinemas, screens, layouts ─────────────────────────

export const cinemaSchema = z.object({
  name: z.string().trim().min(2).max(100),
  cityId: z.string().uuid(),
  address: z.string().trim().min(5).max(300),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  amenities: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /** Refund allowed until this many hours before the show, for this % (basis points) of the ticket price. */
  cancelCutoffHours: z.number().int().min(0).max(72).nullable().optional(),
  cancelRefundBps: z.number().int().min(0).max(10_000).nullable().optional(),
  isActive: z.boolean().default(true),
});
export type CinemaInput = z.infer<typeof cinemaSchema>;
export const cinemaPatchSchema = cinemaSchema.partial();

export interface CinemaRow {
  id: string;
  name: string;
  slug: string;
  cityId: string;
  cityName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  amenities: string[];
  cancelCutoffHours: number | null;
  cancelRefundBps: number | null;
  isActive: boolean;
  screenCount: number;
}

export const FORMATS = ['2D', '3D', 'IMAX', '4DX', 'DOLBY_ATMOS', 'PREMIUM'] as const;
export const screenSchema = z.object({
  name: z.string().trim().min(1).max(60),
  formats: z.array(z.enum(FORMATS)).min(1, 'Pick at least one format'),
  cleaningBufferMin: z.number().int().min(0).max(60).default(15),
  defaultPrices: pricesSchema.nullable().optional(),
  isActive: z.boolean().default(true),
});
export type ScreenInput = z.infer<typeof screenSchema>;
export const screenPatchSchema = screenSchema.partial();

export interface ScreenRow {
  id: string;
  cinemaId: string;
  cinemaName: string;
  name: string;
  formats: string[];
  cleaningBufferMin: number;
  defaultPrices: SeatPrices | null;
  isActive: boolean;
  activeLayoutVersion: number | null;
  seatCount: number | null;
}

/** The layout JSON itself is validated with seat-geometry's validateLayout on the server. */
export const saveLayoutSchema = z.object({ layout: z.custom<TheaterLayout>((v) => typeof v === 'object' && v !== null, 'layout required') });
export type SaveLayoutInput = z.infer<typeof saveLayoutSchema>;

export interface LayoutVersionRow {
  version: number;
  seatCount: number;
  createdAt: string;
  isActive: boolean;
}

// ───────────────────────── Shows ─────────────────────────

export const showsQuery = z.object({
  from: isoDay,
  to: isoDay,
  screenId: z.string().uuid().optional(),
  cinemaId: z.string().uuid().optional(),
  movieId: z.string().uuid().optional(),
});
export type ShowsQuery = z.infer<typeof showsQuery>;

const showCore = {
  screenId: z.string().uuid(),
  movieId: z.string().uuid(),
  language: z.string().trim().min(2).max(30),
  format: z.string().trim().min(2).max(20),
  prices: pricesSchema,
  /** Minutes of ads and trailers before the film starts; included in the show's length. */
  adMinutes: z.number().int().min(0).max(45).default(15),
};
export const createShowSchema = z.object({ ...showCore, startsAt: z.string().datetime({ offset: true }), bookingOpensAt: z.string().datetime({ offset: true }).nullable().optional() });
export type CreateShowInput = z.infer<typeof createShowSchema>;

export const bulkShowsSchema = z
  .object({
    ...showCore,
    fromDate: isoDay,
    toDate: isoDay,
    /** 0 = Monday … 6 = Sunday (IST). */
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).default([0, 1, 2, 3, 4, 5, 6]),
    /** Start times, HH:mm in IST. */
    times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(8),
  })
  .refine((v) => v.toDate >= v.fromDate, { message: 'End date must be on or after the start date', path: ['toDate'] });
export type BulkShowsInput = z.infer<typeof bulkShowsSchema>;

export const patchShowSchema = z.object({
  prices: pricesSchema.optional(),
  language: z.string().trim().min(2).max(30).optional(),
  bookingOpensAt: z.string().datetime({ offset: true }).nullable().optional(),
});
export type PatchShowInput = z.infer<typeof patchShowSchema>;

export interface ShowRow {
  id: string;
  screenId: string;
  screenName: string;
  cinemaId: string;
  cinemaName: string;
  movieId: string;
  movieTitle: string;
  language: string;
  format: string;
  startsAt: string;
  endsAt: string;
  status: string;
  sold: number;
  capacity: number;
  prices: SeatPrices;
}

export interface BulkShowsResult {
  created: number;
  skipped: { startsAt: string; reason: string }[];
}

export interface ShowDetailPartner extends ShowRow {
  layout: TheaterLayout;
  seatStates: Record<string, 'sold' | 'held' | 'blocked'>;
  blocks: { seatKey: string; reason: string }[];
}

export const seatBlockSchema = z.object({
  seatKeys: z.array(z.string().min(1).max(16)).min(1).max(200),
  reason: z.string().trim().min(2).max(120).default('House seat'),
});
export type SeatBlockInput = z.infer<typeof seatBlockSchema>;

export interface SchedulableMovie {
  id: string;
  title: string;
  runtimeMin: number;
  languages: string[];
  formats: string[];
  status: string;
  posterUrl: string | null;
}

// ───────────────────────── F&B ─────────────────────────

export const fnbSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(200).nullable().optional(),
  pricePaise: z.number().int().min(100).max(500_000),
  isVeg: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
});
export type FnbInput = z.infer<typeof fnbSchema>;
export const fnbPatchSchema = fnbSchema.partial();
export interface FnbRow extends Omit<FnbInput, 'description'> {
  id: string;
  cinemaId: string;
  description: string | null;
}

// ───────────────────────── Partner staff ─────────────────────────

export const STAFF_ROLES = ['manager', 'cashier', 'scanner'] as const;
export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(STAFF_ROLES),
  /** Empty = all cinemas of the company. */
  cinemaIds: z.array(z.string().uuid()).default([]),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export const patchStaffSchema = z.object({
  role: z.enum(STAFF_ROLES).optional(),
  cinemaIds: z.array(z.string().uuid()).optional(),
  active: z.boolean().optional(),
});
export type PatchStaffInput = z.infer<typeof patchStaffSchema>;

export interface StaffRow {
  userId: string;
  name: string | null;
  email: string | null;
  role: PartnerStaffRole;
  cinemaIds: string[] | null;
  active: boolean;
  totpEnabled: boolean;
  lastLoginAt: string | null;
}
export interface StaffCreated {
  staff: StaffRow;
  /** Shown once. The person must change it at first sign-in. */
  temporaryPassword: string;
}

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(128).refine((v) => new Set(v).size >= 5, 'Choose a less repetitive password'),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// ───────────────────────── Bookings (read) ─────────────────────────

export const bookingsQuery = paginationQuery.extend({
  from: isoDay.optional(),
  to: isoDay.optional(),
  status: z.enum(['pending_payment', 'confirmed', 'expired', 'failed', 'cancelled', 'refunded']).optional(),
  showId: z.string().uuid().optional(),
});
export type BookingsQuery = z.infer<typeof bookingsQuery>;

export interface BookingRow {
  id: string;
  code: string;
  status: string;
  createdAt: string;
  customer: string | null;
  movieTitle: string;
  cinemaName: string;
  showStartsAt: string;
  seats: string[];
  totalPaise: number;
  ticketSubtotalPaise: number;
  /** Customer view only. */
  extras?: { fnbPaise: number; discountPaise: number; couponCode: string | null; fnbItems: { name: string; qty: number }[]; refundPaise: number | null; canCancel: boolean; cancelNote: string };
}

// ───────────────────────── Admin: partners ─────────────────────────

export const adminPartnersQuery = paginationQuery.extend({
  status: z.enum(['pending_kyc', 'under_review', 'active', 'suspended']).optional(),
});
export type AdminPartnersQuery = z.infer<typeof adminPartnersQuery>;

export interface AdminPartnerRow {
  id: string;
  brandName: string;
  legalName: string;
  status: PartnerStatus;
  ownerName: string | null;
  ownerEmail: string | null;
  cinemas: number;
  createdAt: string;
  kycSubmittedAt: string | null;
}
export interface AdminPartnerDetail extends PartnerProfile {
  createdAt: string;
  owner: { name: string | null; email: string | null; phone: string | null } | null;
  cinemas: { id: string; name: string; city: string; screens: number; isActive: boolean }[];
  staffCount: number;
  stats: { revenuePaise: number; tickets: number; upcomingShows: number };
}
export const commissionSchema = z.object({ commissionBps: z.number().int().min(0).max(5_000).nullable() });
export type CommissionInput = z.infer<typeof commissionSchema>;

// ───────────────────────── Admin: movies ─────────────────────────

export const CERTIFICATES = ['U', 'UA 7+', 'UA 13+', 'UA 16+', 'A', 'S'] as const;
export const movieSchema = z.object({
  title: z.string().trim().min(1).max(150),
  synopsis: z.string().trim().max(2000).nullable().optional(),
  runtimeMin: z.number().int().min(20).max(400),
  certificate: z.enum(CERTIFICATES),
  languages: z.array(z.string().trim().min(2).max(30)).min(1, 'Add at least one language').max(12),
  genres: z.array(z.string().trim().min(2).max(30)).max(8).default([]),
  formats: z.array(z.enum(FORMATS)).default(['2D']),
  releaseDate: isoDay.nullable().optional(),
  status: z.enum(['draft', 'coming_soon', 'now_showing', 'archived']).default('draft'),
});
export type MovieInput = z.infer<typeof movieSchema>;
export const moviePatchSchema = movieSchema.partial();

export const adminMoviesQuery = paginationQuery.extend({
  status: z.enum(['draft', 'coming_soon', 'now_showing', 'archived']).optional(),
});
export type AdminMoviesQuery = z.infer<typeof adminMoviesQuery>;

export interface AdminMovieMedia {
  id: string;
  kind: 'poster' | 'backdrop' | 'trailer' | 'still';
  url: string;
  sizeBytes?: number;
}
export interface AdminMovieRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  certificate: string;
  runtimeMin: number;
  languages: string[];
  releaseDate: string | null;
  posterUrl: string | null;
  hasTrailer: boolean;
  upcomingShows: number;
}
export interface AdminMovieDetail extends Omit<AdminMovieRow, 'posterUrl' | 'hasTrailer' | 'upcomingShows'> {
  synopsis: string | null;
  genres: string[];
  formats: string[];
  media: AdminMovieMedia[];
  credits: { name: string; role: string; character: string | null }[];
}
export const creditsSchema = z.object({
  credits: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        role: z.enum(['cast', 'director', 'writer', 'music', 'producer']),
        character: z.string().trim().max(100).nullable().optional(),
      }),
    )
    .max(60),
});
export type CreditsInput = z.infer<typeof creditsSchema>;

// ───────────────────────── Admin: users & admins ─────────────────────────

export const adminUsersQuery = paginationQuery.extend({
  status: z.enum(['active', 'blocked']).optional(),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuery>;

export interface AdminUserRow {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
  bookings: number;
}

export const createAdminSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(['super_admin', 'ops', 'finance', 'support', 'content']),
});
export type CreateAdminInput = z.infer<typeof createAdminSchema>;
export interface AdminAccountRow {
  userId: string;
  name: string | null;
  email: string | null;
  role: AdminRole;
  active: boolean;
  lastLoginAt: string | null;
}
export interface AdminCreated {
  admin: AdminAccountRow;
  /** All shown once. */
  temporaryPassword: string;
  totpSecret: string;
  otpauthUri: string;
}

// ───────────────────────── Admin: cities, tax, coupons, settings, audit ─────────────────────────

export const citySchema = z.object({
  name: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  stateCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Two-letter state code, like KA'),
  isActive: z.boolean().default(true),
});
export type CityInput = z.infer<typeof citySchema>;
export const cityPatchSchema = citySchema.partial();
export interface CityRow extends CityInput {
  id: string;
  slug: string;
  cinemas: number;
}

export const taxRuleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  appliesTo: z.enum(['ticket', 'convenience_fee', 'fnb']),
  stateCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable().optional(),
  minUnitPaise: z.number().int().min(0).default(0),
  maxUnitPaise: z.number().int().min(0).nullable().optional(),
  rateBps: z.number().int().min(0).max(10_000),
  effectiveFrom: isoDay,
  effectiveTo: isoDay.nullable().optional(),
});
export type TaxRuleInput = z.infer<typeof taxRuleSchema>;
export interface TaxRuleRow extends Omit<TaxRuleInput, 'stateCode' | 'maxUnitPaise' | 'effectiveTo'> {
  id: string;
  stateCode: string | null;
  maxUnitPaise: number | null;
  effectiveTo: string | null;
}

export const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, '4–20 letters or digits'),
    description: z.string().trim().max(200).nullable().optional(),
    discountType: z.enum(['flat', 'percent']),
    /** Paise for flat, basis points for percent. */
    value: z.number().int().min(1),
    maxDiscountPaise: z.number().int().min(100).nullable().optional(),
    minOrderPaise: z.number().int().min(0).default(0),
    usageLimit: z.number().int().min(1).nullable().optional(),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    fundedBy: z.enum(['platform', 'partner']).default('platform'),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.discountType !== 'percent' || v.value <= 10_000, { message: 'A percentage cannot exceed 100%', path: ['value'] })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), { message: 'End must be after the start', path: ['endsAt'] });
export type CouponInput = z.infer<typeof couponSchema>;
export interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  discountType: 'flat' | 'percent';
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  usageLimit: number | null;
  perUserLimit: number;
  usedCount: number;
  fundedBy: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

export const SETTING_KEYS = ['convenienceFeePaise', 'defaultCommissionBps', 'seatHoldMinutes', 'maxSeatsPerBooking'] as const;
export const settingValueSchema = z.object({ value: z.number().int().min(0) });
export interface SettingRow {
  key: (typeof SETTING_KEYS)[number];
  label: string;
  description: string;
  value: number;
  unit: 'paise' | 'bps' | 'minutes' | 'count';
  min: number;
  max: number;
}

export const auditQuery = paginationQuery.extend({
  entityType: z.string().trim().max(40).optional(),
  actorId: z.string().uuid().optional(),
});
export type AuditQuery = z.infer<typeof auditQuery>;
export interface AuditRow {
  id: number;
  createdAt: string;
  actorName: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: unknown;
  ip: string | null;
}
