import type {
  CinemaShowtimes,
  City,
  MovieDetail,
  MovieFacets,
  MovieSummary,
  SeatMap,
  ShowDetail,
  Offer,
  PersonDetail,
  PersonReviewsPage,
  TonightShow,
  VenueDetail,
  VenueSummary,
} from '@cinekart/contracts';

/** Server components call the API directly; the browser uses the public URL. */
const BASE = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function get<T>(path: string, init?: RequestInit & { next?: { revalidate?: number } }): Promise<T> {
  const res = await fetch(`${BASE}/v1${path}`, init);
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    body: string,
  ) {
    super(`API ${status}: ${body.slice(0, 200)}`);
  }
}

export const api = {
  cities: () => get<City[]>('/cities', { next: { revalidate: 3600 } }),
  movies: (city: string, extra: Record<string, string> = {}) =>
    get<MovieSummary[]>(`/movies?${new URLSearchParams({ ...(city ? { city } : {}), ...extra })}`, { next: { revalidate: 60 } }),
  comingSoon: () => get<MovieSummary[]>('/movies?status=coming_soon', { next: { revalidate: 120 } }),
  tonight: async (city: string) =>
    (await get<TonightShow[]>(`/shows/tonight?city=${encodeURIComponent(city)}`, { next: { revalidate: 30 } })).filter((s) => new Date(s.startsAt).getTime() > Date.now()),
  venues: (city: string) => get<VenueSummary[]>(`/venues?city=${encodeURIComponent(city)}`, { next: { revalidate: 60 } }),
  // Showtimes are time-critical: never serve a cached list that still offers a show that has started.
  venue: (id: string) => get<VenueDetail>(`/venues/${id}`, { cache: 'no-store' }),
  offers: () => get<Offer[]>("/offers", { next: { revalidate: 60 } }),
  person: (id: string) => get<PersonDetail>(`/people/${id}`, { next: { revalidate: 60 } }),
  personReviews: (id: string) => get<PersonReviewsPage>(`/people/${id}/reviews`, { cache: "no-store" }),
  facets: () => get<MovieFacets>('/movies/facets', { next: { revalidate: 300 } }),
  similar: (slug: string) => get<MovieSummary[]>(`/movies/${encodeURIComponent(slug)}/similar`, { next: { revalidate: 300 } }),
  movie: (slug: string) => get<MovieDetail>(`/movies/${encodeURIComponent(slug)}`, { next: { revalidate: 300 } }),
  showtimes: (slug: string, city: string, date: string, filters: { language?: string; format?: string } = {}) =>
    get<CinemaShowtimes[]>(`/movies/${encodeURIComponent(slug)}/shows?${new URLSearchParams({ city, date, ...filters })}`, { cache: 'no-store' }),
  show: (id: string) => get<ShowDetail>(`/shows/${id}`, { cache: 'no-store' }),
  seatMap: (id: string) => get<SeatMap>(`/shows/${id}/seatmap`, { cache: 'no-store' }),
};

export const DEFAULT_CITY = 'bengaluru';

/** ₹ amount from paise, Indian digit grouping, no decimals when whole. */
export function formatPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

const IST = 'Asia/Kolkata';
export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: IST }).format(new Date(iso));
export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: IST }).format(new Date(iso));

/** The next `n` IST calendar dates as YYYY-MM-DD, starting today. */
export function nextDates(n: number): string[] {
  const base = Date.now() + 330 * 60_000;
  return Array.from({ length: n }, (_, i) => new Date(base + i * 86_400_000).toISOString().slice(0, 10));
}
