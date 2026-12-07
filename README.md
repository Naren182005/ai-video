# CineKart — Short Drama Streaming MVP

A mobile-first, installable PWA for serialized short dramas. Local creators upload series and episodes, viewers watch the first 2 episodes free and unlock the rest (via instant simulated checkout or manual bKash TrxID), and creators earn a **20% revenue share** (80% platform).

Built 100% on **free tools & free tiers**:
- **Frontend:** Next.js (App Router) + Tailwind CSS + PWA Manifest (`apps/web`)
- **Backend / DB / Auth / Storage:** Supabase Free Tier (Postgres, RLS, Email/Password Auth, Private Storage bucket)
- **Hosting:** Cloudflare Pages or Netlify (free tier)

---

## Quick Start (Local Development)

1. **Install dependencies:**
   ```powershell
   cd D:\3D-CINE\cinekart-main
   pnpm install
   ```

2. **Create a Supabase project (Free):**
   - Go to [supabase.com](https://supabase.com) and create a new project.
   - Open **SQL Editor**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
     This creates all tables, RLS policies, triggers (auto-profile + Ep 1–2 free rule), the private `videos` bucket, and seed data (**2 creators, 3 series, 5 episodes each**).
   - *(Optional for fast testing)* In **Authentication → Providers → Email**, disable **Confirm email** so new signups sign in immediately.

3. **Configure environment variables:**
   Create `apps/web/.env.local` using `.env.example`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

   # "simulated" (instant unlock) or "bkash_manual" (TrxID + admin verify)
   PAYMENT_MODE=simulated
   NEXT_PUBLIC_PAYMENT_MODE=simulated
   NEXT_PUBLIC_PLATFORM_BKASH_NUMBER=01700000000
   ```

4. **Run the app:**
   ```powershell
   pnpm --filter @cinekart/web dev
   ```
   Open `http://localhost:3000`.

---

## Promoting a User to Admin

Admin accounts cannot be created from the public signup form. To promote any registered user to `admin`:
1. Sign up normally at `/login`.
2. Open **Supabase → SQL Editor** and run:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'your-admin@example.com');
   ```
3. Sign out and sign back in, then open `/admin`.

---

## Admin Guide

1. **Approve or Reject Content (`/admin` → Pending Content):**
   - Review newly submitted series and episodes.
   - Click **Approve** to publish them to the public feed (`/` and `/series/[id]`), or **Reject** to hide them.
2. **Verify bKash Payments (`/admin` → Payments):**
   - When `PAYMENT_MODE=bkash_manual`, users send money to `NEXT_PUBLIC_PLATFORM_BKASH_NUMBER` and submit their TrxID.
   - Check your bKash app/statement for the matching TrxID and amount, then click **Verify** (automatically unlocks the episode and records the 20/80 revenue split) or **Reject**.
3. **Manage Creators & Monthly Payouts (`/admin` → Creators):**
   - View each creator's bKash number, **Total Earned (20%)**, **Paid Out**, and **Unpaid Balance**.
   - After sending the creator's monthly bKash payout, click **Mark ৳X Paid** to record the payout and reset their unpaid balance.
4. **Revenue Summary (`/admin` → Revenue Summary):**
   - View total unlocks, gross revenue, platform share (80%), creator share (20%), and total paid out.

---

## Free Deployment (Netlify or Cloudflare Pages)

### Option A: Netlify (Free)
1. Push this repo to GitHub.
2. In Netlify, **Add new site → Import an existing project**.
3. Set:
   - **Base directory:** `apps/web`
   - **Build command:** `pnpm install && pnpm build`
   - **Publish directory:** `.next`
4. Add all environment variables from `.env.example` in **Site configuration → Environment variables**.
5. Deploy.

### Option B: Cloudflare Pages (Free)
1. Connect your GitHub repo in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Use the `@cloudflare/next-on-pages` adapter or Netlify's Next.js runtime, set the root/build directory to `apps/web`, add the environment variables from `.env.example`, and deploy.
