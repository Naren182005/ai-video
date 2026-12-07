/**
 * Shared API contracts: request schemas (validated on the server with Zod) and response
 * types (consumed by the web, partner and admin apps). Paths are relative to /v1.
 */
import type { SeatType, TheaterLayout } from '@cinekart/seat-geometry';
import { z } from 'zod';

// ───────────────────────── Auth ─────────────────────────

/** Indian mobile numbers in E.164 (+91 followed by 10 digits starting 6–9). */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (/^[6-9]\d{9}$/.test(v) ? `+91${v}` : v))
  .pipe(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter a valid Indian mobile number'));

export const requestOtpSchema = z.object({ phone: phoneSchema });
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, 'OTP is 6 digits'),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

/** Which sign-in surface a request comes from. Staff accounts can only sign in to their own portal. */
export const portalSchema = z.enum(['partner', 'admin']);
export type Portal = z.infer<typeof portalSchema>;

/** Session audience, also used to name the refresh cookie so the three apps never share a session. */
export const audienceSchema = z.enum(['customer', 'partner', 'admin']);
export type Audience = z.infer<typeof audienceSchema>;

const emailSchema = z.string().trim().toLowerCase().email().max(254);

/**
 * Passwords: 10–128 characters and not a single repeated character.
 * Length matters more than composition rules (NIST 800-63B), so we do not force symbols.
 */
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((v) => new Set(v).size >= 5, 'Choose a less repetitive password');

const totpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Authenticator code is 6 digits');

export const staffLoginSchema = z.object({
  portal: portalSchema,
  email: emailSchema,
  // No policy on login: never reveal the password rules to someone guessing.
  password: z.string().min(1).max(128),
  totp: totpCode.optional(),
});
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;

export const partnerRegisterSchema = z.object({
  brandName: z.string().trim().min(2).max(80),
  legalName: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  phone: phoneSchema.optional(),
  password: passwordSchema,
});
export type PartnerRegisterInput = z.infer<typeof partnerRegisterSchema>;

export const refreshSchema = z.object({ audience: audienceSchema });
export type RefreshInput = z.infer<typeof refreshSchema>;

export const updateProfileSchema = z
  .object({ name: z.string().trim().min(2).max(80).optional(), email: emailSchema.optional() })
  .refine((v) => v.name !== undefined || v.email !== undefined, 'Nothing to update');
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const totpCodeSchema = z.object({ code: totpCode });
export type TotpCodeInput = z.infer<typeof totpCodeSchema>;

export interface TotpSetup {
  /** Base32 secret for manual entry. */
  secret: string;
  /** otpauth:// URI to render as a QR code. */
  otpauthUri: string;
}

export type UserRole = 'customer' | 'partner_staff' | 'admin';
export type PartnerStatus = 'pending_kyc' | 'under_review' | 'active' | 'suspended';
export type PartnerStaffRole = 'owner' | 'manager' | 'cashier' | 'scanner';
export type AdminRole = 'super_admin' | 'ops' | 'finance' | 'support' | 'content';

export interface AuthUser {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  role: UserRole;
  totpEnabled: boolean;
  /** True after an owner created the account with a temporary password. */
  mustChangePassword: boolean;
  /** Present for partner staff. */
  partner?: { id: string; brandName: string; status: PartnerStatus; staffRole: PartnerStaffRole };
  /** Present for admins. */
  adminRole?: AdminRole;
}

export interface AuthSession {
  /** Seconds until the access token expires. The refresh token travels in an httpOnly cookie. */
  expiresIn: number;
  accessToken: string;
  user: AuthUser;
}

/** Error codes the sign-in forms react to. TOTP_REQUIRED means the password was right but a code is needed. */
export const AUTH_ERROR = {
  TOTP_REQUIRED: 'TOTP_REQUIRED',
  TOTP_INVALID: 'TOTP_INVALID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
} as const;

export interface PartnerDashboard {
  partner: { id: string; brandName: string; status: PartnerStatus };
  counts: { cinemas: number; screens: number; upcomingShows: number };
}

export interface AdminDashboard {
  counts: { customers: number; partners: number; partnersPendingReview: number; movies: number; bookingsToday: number };
}

// ───────────────────────── Catalog ─────────────────────────

export const listMoviesQuery = z.object({
  city: z.string().min(1).optional(),
  status: z.enum(['now_showing', 'coming_soon']).default('now_showing'),
  language: z.string().optional(),
  genre: z.string().optional(),
  format: z.string().optional(),
  certificate: z.string().optional(),
  /** Title search (case-insensitive, matches anywhere). */
  q: z.string().trim().max(80).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z.enum(['popular', 'rating', 'newest', 'az']).default('popular'),
});
export type ListMoviesQuery = z.infer<typeof listMoviesQuery>;

export interface MovieSummary {
  id: string;
  slug: string;
  title: string;
  certificate: string;
  runtimeMin: number;
  languages: string[];
  genres: string[];
  formats: string[];
  releaseDate: string | null;
  avgRating: number | null;
  ratingCount: number;
  posterUrl: string | null;
  /** Wide artwork for hero banners; null until uploaded. */
  backdropUrl: string | null;
  /** First sentence of the synopsis, for cards. */
  tagline: string | null;
}

export interface MovieDetail extends MovieSummary {
  status: string;
  synopsis: string | null;
  backdropUrl: string | null;
  /** HLS master playlist for the trailer (playable as a WebGL VideoTexture). */
  trailerHlsUrl: string | null;
  /** Gallery images, in display order. */
  stills: string[];
  cast: { personId: string; name: string; character: string | null; photoUrl: string | null }[];
  crew: { personId: string; name: string; role: string }[];
}

// ───────────────────────── Venues & shows ─────────────────────────

export interface City {
  id: string;
  name: string;
  slug: string;
  state: string;
}

/** ISO date (YYYY-MM-DD) in IST. */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const movieShowsQuery = z.object({
  city: z.string().min(1),
  date: isoDate,
  language: z.string().optional(),
  format: z.string().optional(),
});
export type MovieShowsQuery = z.infer<typeof movieShowsQuery>;

export interface ShowtimeSummary {
  id: string;
  startsAt: string;
  language: string;
  format: string;
  /** Lowest and highest seat price in paise. */
  minPricePaise: number;
  maxPricePaise: number;
  /** 'available' | 'filling_fast' (>70% sold) | 'sold_out' */
  availability: 'available' | 'filling_fast' | 'sold_out';
}

export interface CinemaShowtimes {
  cinema: { id: string; name: string; address: string; amenities: string[]; lat: number | null; lng: number | null };
  shows: ShowtimeSummary[];
}

export interface ShowDetail {
  id: string;
  startsAt: string;
  endsAt: string;
  language: string;
  format: string;
  status: string;
  movie: MovieSummary & { trailerHlsUrl: string | null };
  cinema: { id: string; name: string; address: string };
  screen: { id: string; name: string };
}

export type SeatStatus = 'available' | 'held' | 'sold' | 'blocked';

/** Everything the 3D seat view needs in one request. */
export interface SeatMap {
  demoCheckout: boolean;
  showId: string;
  layout: TheaterLayout;
  prices: Partial<Record<SeatType, number>>;
  /** Only non-available seats are listed; any seat key absent here is available. */
  unavailable: Record<string, Exclude<SeatStatus, 'available'>>;
  /** Server time, so clients can align hold countdowns. */
  serverTime: string;
}

// ───────────────────────── Holds (Phase 4) ─────────────────────────

export const MAX_SEATS_PER_BOOKING = 10;

export const createHoldSchema = z.object({
  seatKeys: z
    .array(z.string().min(1).max(16))
    .min(1)
    .max(MAX_SEATS_PER_BOOKING)
    .refine((keys) => new Set(keys).size === keys.length, 'Duplicate seats'),
});
export type CreateHoldInput = z.infer<typeof createHoldSchema>;

/** What the customer wants to buy: seats, optional snacks and an optional coupon. Used for quotes and payment alike. */
export const checkoutSelectionSchema = createHoldSchema.extend({
  fnb: z.array(z.object({ itemId: z.string().uuid(), qty: z.number().int().min(1).max(10) })).max(20).default([]),
  couponCode: z.string().trim().toUpperCase().max(30).optional(),
});
export type CheckoutSelection = z.infer<typeof checkoutSelectionSchema>;

export const demoPaymentSchema = checkoutSelectionSchema.extend({
  requestId: z.string().uuid(),
  expectedTotalPaise: z.number().int().nonnegative(),
});

export interface CheckoutQuote {
  ticketPaise: number;
  fnbPaise: number;
  discountPaise: number;
  totalPaise: number;
  /** Present when a coupon code was sent. */
  coupon: { code: string; ok: boolean; message: string } | null;
}

export interface FnbItem {
  id: string;
  name: string;
  description: string | null;
  pricePaise: number;
  isVeg: boolean;
}
export type DemoPaymentInput = z.infer<typeof demoPaymentSchema>;
export interface DemoReceipt {
  code: string;
  totalPaise: number;
}

export interface Hold {
  holdId: string;
  showId: string;
  seatKeys: string[];
  expiresAt: string;
}

/** Real-time seat deltas broadcast on the `show:{id}` Socket.IO room. */
export interface SeatDelta {
  showId: string;
  seatKeys: string[];
  status: SeatStatus;
}

// ───────────────────────── Errors ─────────────────────────

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

export * from './management';
export * from './engagement';
