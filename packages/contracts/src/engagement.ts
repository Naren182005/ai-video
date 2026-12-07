import type { MovieSummary } from './index';
import { z } from 'zod';

// ───────────────────────── Ratings & reviews ─────────────────────────

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(2000).nullable().optional(),
  spoiler: z.boolean().default(false),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const listReviewsQuery = z.object({
  sort: z.enum(['helpful', 'newest', 'highest', 'lowest']).default('helpful'),
  verified: z.enum(['1', '0']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(10),
});
export type ListReviewsQuery = z.infer<typeof listReviewsQuery>;

export interface ReviewItem {
  id: string;
  rating: number;
  body: string | null;
  spoiler: boolean;
  /** Reviewer holds a confirmed booking for this movie. */
  verified: boolean;
  author: string;
  helpfulCount: number;
  createdAt: string;
  /** Set only when the caller is signed in. */
  mine: boolean;
  votedHelpful: boolean;
}

export interface RatingSummary {
  avg: number | null;
  count: number;
  verifiedAvg: number | null;
  verifiedCount: number;
  /** Index 0 = 1 star … index 4 = 5 stars. */
  distribution: [number, number, number, number, number];
}

export interface ReviewsPage {
  summary: RatingSummary;
  items: ReviewItem[];
  total: number;
  page: number;
  pageSize: number;
  /** The caller's own review, so the form can prefill. */
  mine: ReviewItem | null;
  /** Whether the caller holds a confirmed booking for this movie. */
  canVerify: boolean;
}

export interface WatchlistItem {
  movieId: string;
  slug: string;
  title: string;
  posterUrl: string | null;
  status: string;
  releaseDate: string | null;
  addedAt: string;
}

/** Moods are curated groupings over genres, shown as chips on the home page. */
export interface MovieFacets {
  languages: string[];
  genres: string[];
  formats: string[];
  certificates: string[];
}

/** One bookable show in the "Tonight near you" rail. */
export interface TonightShow {
  showId: string;
  startsAt: string;
  format: string;
  language: string;
  minPricePaise: number;
  availability: 'available' | 'filling_fast' | 'sold_out';
  seatsLeft: number;
  movie: { slug: string; title: string; certificate: string; posterUrl: string | null; avgRating: number | null };
  cinema: { name: string };
}

// ───────────────────────── Cinemas & offers (public) ─────────────────────────

export interface VenueSummary {
  id: string;
  name: string;
  address: string;
  citySlug: string;
  amenities: string[];
  lat: number | null;
  lng: number | null;
  /** Films with at least one upcoming show. */
  filmsNow: number;
  cancelCutoffHours: number | null;
  cancelRefundBps: number | null;
}

export interface VenueDetail extends VenueSummary {
  /** Upcoming shows for the next three days, grouped by film. */
  films: {
    slug: string;
    title: string;
    certificate: string;
    posterUrl: string | null;
    genres: string[];
    shows: { id: string; startsAt: string; format: string; language: string; screen: string; minPricePaise: number }[];
  }[];
}

export interface Offer {
  code: string;
  description: string | null;
  /** 'percent' value is in basis points, 'flat' in paise. */
  discountType: string;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: string;
}

// ───────────────────────── People (cast & crew) ─────────────────────────

export const personReviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(1000).nullable().optional(),
});
export type PersonReviewInput = z.infer<typeof personReviewInputSchema>;

export interface PersonReviewItem {
  id: string;
  rating: number;
  body: string | null;
  author: string;
  createdAt: string;
}

export interface PersonDetail {
  id: string;
  name: string;
  photoUrl: string | null;
  bio: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  roles: string[];
  rating: { avg: number | null; count: number; distribution: [number, number, number, number, number] };
  filmography: (MovieSummary & { role: string; character: string | null; status: string })[];
}

export interface PersonReviewsPage {
  items: PersonReviewItem[];
  total: number;
  mine: PersonReviewItem | null;
}
