# CineKart

Cinema booking platform with an interactive 3D seat experience: walk the actual hall, sit in any
seat, and watch the trailer on the screen from that exact view before you book.

The full architecture and roadmap: see the project plan (`docs/` to follow).

## Monorepo

| Path | What |
| --- | --- |
| `packages/seat-geometry` | Layout → 3D hall: seat placement, rake, curved rows, view scoring, best-block finder, no-single-gap rule, seat hopping |
| `packages/db` | Drizzle/Postgres schema, migrations (incl. double-booking and show-overlap guards), seed |
| `packages/config` | Shared TypeScript config |
| `infra/compose` | Local Postgres, Redis, SeaweedFS (S3), Meilisearch, Mailpit |
| `apps/*` | web, partner, admin, api, worker (coming next) |

## Getting started

Requires Node 22+, pnpm 10+, Docker Desktop (running).

```sh
pnpm install
cp .env.example .env
pnpm infra:up          # Postgres, Redis, SeaweedFS (S3), Meilisearch, Mailpit
pnpm exec turbo run build --filter='./packages/*'  # build shared packages
pnpm db:migrate
pnpm db:seed           # disposable demo DB only: resets tables and creates a demo cinema, 3D-ready screen, movies, a week of shows
pnpm test
```

## Key invariants

- **No double-booking:** Redis holds seats atomically for speed; Postgres enforces
  `UNIQUE (show_id, seat_key) WHERE status IN ('pending','confirmed')` as the final guard.
- **No overlapping shows:** a GiST exclusion constraint on `(screen_id, [starts_at, ends_at + buffer))`.
- **Money** is integer paise everywhere; **taxes** come from the `tax_rules` table, never code.
- **Layouts are versioned;** shows pin a version so editing a layout never moves sold seats.

## Sign-in for each role

| Role | App (dev port) | How they get an account | How they sign in |
| --- | --- | --- | --- |
| Customer | `apps/web` (3000) | Automatic on first sign-in | Mobile number + one-time code (SMS). In dev the code is shown on screen and logged by the API |
| Theater partner | `apps/partner` (3001) | Self-service at `/register` (creates the company, pending KYC, plus its owner) | Email + password; optional authenticator app (Security page) |
| Admin | `apps/admin` (3002) | **No public sign-up.** Created from the command line | Email + password + authenticator code, always |

Create the first admin (prints the password and authenticator secret once):

```sh
pnpm admin:create --email you@company.com --name "Your Name" [--role super_admin|ops|finance|support|content]
# rotate credentials of an existing admin (revokes their sessions):
pnpm admin:create --email you@company.com --name "Your Name" --reset
```

How sessions work: a 15-minute access token is kept in memory only; a rotating refresh token lives in an httpOnly cookie
named per portal (`ck_rt_customer`, `ck_rt_partner`, `ck_rt_admin`), so the three apps never share a login. Reusing an
old refresh token signs out that whole session family. Staff passwords are Argon2id; TOTP secrets are AES-256-GCM
encrypted (`TOTP_ENC_KEY`, required in production: `openssl rand -base64 32`).

## Customer demo

Use Node 22+, pnpm 10+, and the local Docker Compose stack. The customer flow uses PostgreSQL and Redis. Set `SMS_PROVIDER=console` and `DEMO_CHECKOUT=true` in the root `.env`. The API reads this file in development. Demo payments are disabled in production.

For a fresh disposable database, follow Getting started above. **The seed resets booking and catalog tables.** For an existing demo database with upcoming shows, skip the seed. Run `pnpm dev` from the project root to start the apps and API, then open http://localhost:3000.

1. Browse a movie and choose an upcoming show. The standalone 3D hall at `/demo` is a preview. Scheduled shows support checkout.
2. Pick seats and choose **Sign in to book**. Enter a test mobile number and type the six-digit code shown on the page. First-time customers can fill in their name or skip that step. The app returns to the selected seats.
3. Choose **Pay in demo** to confirm at the displayed seat total. The simulation omits fees and taxes and requires no payment details. Seats become sold when payment is confirmed.
4. Open **Account / My tickets** to see the booking reference, seats, show time and total. Partner and admin booking lists also include these demo sales. Use a dedicated demo database to keep simulated revenue separate.

With the demo stack running and a fresh seeded test database, run `pnpm --filter @cinekart/api exec vitest run test/api.e2e.ts --hookTimeout 90000` to check the customer flow.

### Multi-city demo data

Run `pnpm db:populate` against a migrated local PostgreSQL database to add the larger fictional catalog. It reads the root `.env` and runs in one transaction. The original `db:seed` is a separate reset command.

The expansion includes eight cities, two Lantern cinemas per city, two screens per cinema, 24 original films, 256 synthetic customer profiles and four menu items per location. Each new show has seat prices, sample sold seats, matching simulated payments and confirmation events. The population window covers seven days of history, today and the following thirteen days in India. Rerunning the command fills new dates and skips existing shows. Use the City selector on the customer home page or the showtimes page to explore.

### Booking experience research

Public product and support pages reviewed on 4 December 2026. The comparisons below describe the published customer flows. CineKart's priorities are product decisions for this demo.

| Customer question | Observed booking flow | Implication for CineKart |
| --- | --- | --- |
| Where can I see a film in my language? | District lists venues and amenities by city. Its cinema page narrows sessions by language, format and time of day. [District cinema directory](https://www.district.in/movies/cinemas-in-bengaluru) ? [Cinema showtimes](https://www.district.in/movies/cinepolis-sjr-spectrum-mall-bangalore-CD9637) | City selection and language/format filtering are available. A cinema-first directory would serve people who choose a neighbourhood before choosing a film. |
| Will these seats still be available after sign-in? | BookMyShow describes a temporary reservation when the customer proceeds from selection, with seats released after an incomplete transaction. [Seat reservation support](https://support.bookmyshow.com/support/solutions/articles/4000159867-transaction-didn-t-go-thru-and-seats-appeared-to-be-blocked) | CineKart validates and sells seats atomically at confirmation. The next checkout milestone is a timed group hold. Test two customers choosing overlapping groups, an abandoned checkout and a retry immediately after expiry. |
| Can everyone in my group access this screening? | AMC labels individual showtimes for open captions and distinguishes audio description, closed-caption devices and wheelchair spaces. [Open captions](https://www.amctheatres.com/open-caption) ? [Assistive moviegoing](https://www.amctheatres.com/assistive-moviegoing) | CineKart shows venue amenities and supports wheelchair and companion seats. Caption and audio-description fields belong on each show. Test two screenings of the same film with different accommodations. |
| Can I change my plans? | BookMyShow ties cancellation availability, cutoffs and refund amounts to the cinema. Fandango distinguishes refunds, exchange credit and concession eligibility. [BookMyShow cancellations](https://support.bookmyshow.com/support/solutions/articles/4000188403-cancellation-of-a-ticket) ? [Fandango ticket and concessions policy](https://www.fandango.com/policies/ticket-and-concessions-policy) | Show the venue policy before confirmation, then preview the simulated refund from My tickets. Repeated cancellation should release the seats once and record one refund. |
| What do I present at the door? | BookMyShow lets customers retrieve an M-ticket from their orders and scan its QR code at entry. [M-ticket support](https://support.bookmyshow.com/support/solutions/articles/4000188581--m-ticket-for-movies) | CineKart already saves receipts. Pair a ticket code with a staff check-in flow. Verify the correct cinema and show, and give staff a clear result on a second scan. |
| Can I collect snacks without queuing? | AMC lets guests choose the theatre, items and pickup time. Its integration guide distinguishes standalone pickup from a ticket-linked order. [AMC order ahead](https://www.amctheatres.com/food-and-drink/order-ahead) ? [Express pickup integration](https://developers.amctheatres.com/GettingStarted/PurchasingExpressPickupConcessions) | The demo now has venue-specific menus. A customer order should use the booked venue's items, retain their purchase prices, and appear in a partner pickup queue. |

## Management portals

**Partner portal (`apps/partner`)**: dashboard (revenue, tickets, occupancy, top movies, time-of-week heatmap), KYC/verification,
cinemas, screens, a grid **seat-layout editor with live 3D preview** (versioned), F&B menu, weekly **schedule** (single and bulk
scheduling, overlap detection by the database), per-show seat map with seat blocks and price edits, bookings with CSV export, team
(owner / manager / cashier / scanner) and security. Shows can only be scheduled once an admin has approved the company.

**Admin console (`apps/admin`)**: platform dashboard, partner review queue (approve / reject / suspend, commission), movie catalog
with poster, backdrop and trailer upload, customers, admin users (with role-based access), cities, tax rules, coupons, platform
settings, all bookings, audit log.

Seed demo data and partner/staff demo logins (passwords are printed once):

```sh
pnpm db:seed
pnpm demo:accounts
```

Deferred (not built yet): HLS transcoding of trailers (MP4 plays directly), seat holds / Razorpay checkout / refunds / settlements,
box-office POS and QR scanner, email verification and password reset, real-time seat updates, scheduled booking-open times.
