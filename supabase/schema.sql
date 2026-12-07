-- =============================================================================
-- CineKart Short Drama Streaming Platform (MVP)
-- Supabase Schema + Row Level Security (RLS) + Triggers + Storage Bucket
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  role text not null default 'user' check (role in ('user', 'creator', 'admin')),
  bkash_number text,
  created_at timestamptz not null default now()
);

create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  thumbnail_url text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.episodes (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  episode_number integer not null check (episode_number >= 1),
  title text not null,
  video_url text not null,
  video_source text not null default 'url' check (video_source in ('url', 'storage')),
  price_bdt integer not null default 0 check (price_bdt >= 0),
  is_free boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (series_id, episode_number)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  amount integer not null check (amount >= 0),
  method text not null check (method in ('simulated', 'bkash_manual')),
  trx_id text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  amount integer not null check (amount >= 0),
  creator_share integer not null check (creator_share >= 0),
  platform_share integer not null check (platform_share >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, episode_id)
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null check (amount > 0),
  note text,
  paid_at timestamptz not null default now(),
  paid_by uuid references public.profiles(id) on delete set null
);

-- Indexes for common queries
create index if not exists idx_series_creator on public.series(creator_id);
create index if not exists idx_series_status on public.series(status);
create index if not exists idx_episodes_series on public.episodes(series_id, episode_number);
create index if not exists idx_episodes_status on public.episodes(status);
create index if not exists idx_payments_user on public.payments(user_id);
create index if not exists idx_payments_status on public.payments(status);
create index if not exists idx_unlocks_user_episode on public.unlocks(user_id, episode_id);
create index if not exists idx_unlocks_episode on public.unlocks(episode_id);
create index if not exists idx_payouts_creator on public.payouts(creator_id);

-- -----------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS & TRIGGERS
-- -----------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_creator_or_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('creator', 'admin')
  );
$$;

-- Automatically create a profile row when a user signs up via Supabase Auth.
-- Only 'user' or 'creator' can be chosen at signup; 'admin' must be promoted via SQL.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'user');
  if requested_role in ('user', 'creator') then
    safe_role := requested_role;
  else
    safe_role := 'user';
  end if;

  insert into public.profiles (id, name, role, bkash_number)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(coalesce(new.email, ''), '@', 1)),
    safe_role,
    new.raw_user_meta_data->>'bkash_number'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Episodes with episode_number <= 2 are automatically is_free = true.
create or replace function public.enforce_episode_free_rule()
returns trigger
language plpgsql
as $$
begin
  if new.episode_number <= 2 then
    new.is_free := true;
    new.price_bdt := 0;
  else
    new.is_free := false;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_episodes_free_rule on public.episodes;
create trigger trg_episodes_free_rule
  before insert or update on public.episodes
  for each row execute function public.enforce_episode_free_rule();

-- -----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.series enable row level security;
alter table public.episodes enable row level security;
alter table public.payments enable row level security;
alter table public.unlocks enable row level security;
alter table public.payouts enable row level security;

-- PROFILES
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (
    auth.uid() = id
    or public.is_admin()
    or exists (
      select 1 from public.series s
      where s.creator_id = profiles.id and s.status = 'approved'
    )
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select role from public.profiles where id = auth.uid())
  );

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles
  for update using (public.is_admin());

-- SERIES
drop policy if exists "series_select_approved_or_owner_or_admin" on public.series;
create policy "series_select_approved_or_owner_or_admin" on public.series
  for select using (
    status = 'approved'
    or creator_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "series_insert_creator" on public.series;
create policy "series_insert_creator" on public.series
  for insert with check (
    creator_id = auth.uid()
    and public.is_creator_or_admin()
    and status = 'pending'
  );

drop policy if exists "series_update_owner_or_admin" on public.series;
drop policy if exists "series_update_owner" on public.series;
create policy "series_update_owner" on public.series
  for update using (creator_id = auth.uid())
  with check (creator_id = auth.uid() and status = 'pending');

drop policy if exists "series_update_admin" on public.series;
create policy "series_update_admin" on public.series
  for update using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "series_delete_owner_or_admin" on public.series;
create policy "series_delete_owner_or_admin" on public.series
  for delete using (
    creator_id = auth.uid() or public.is_admin()
  );

-- EPISODES
drop policy if exists "episodes_select_approved_or_owner_or_admin" on public.episodes;
create policy "episodes_select_approved_or_owner_or_admin" on public.episodes
  for select using (
    (
      status = 'approved'
      and exists (
        select 1 from public.series s
        where s.id = episodes.series_id and s.status = 'approved'
      )
    )
    or exists (
      select 1 from public.series s
      where s.id = episodes.series_id and s.creator_id = auth.uid()
    )
    or public.is_admin()
  );

drop policy if exists "episodes_insert_owner" on public.episodes;
create policy "episodes_insert_owner" on public.episodes
  for insert with check (
    public.is_creator_or_admin()
    and status = 'pending'
    and exists (
      select 1 from public.series s
      where s.id = episodes.series_id and s.creator_id = auth.uid()
    )
  );

drop policy if exists "episodes_update_owner_or_admin" on public.episodes;
drop policy if exists "episodes_update_owner" on public.episodes;
create policy "episodes_update_owner" on public.episodes
  for update using (
    exists (
      select 1 from public.series s
      where s.id = episodes.series_id and s.creator_id = auth.uid()
    )
  )
  with check (
    status = 'pending'
    and exists (
      select 1 from public.series s
      where s.id = episodes.series_id and s.creator_id = auth.uid()
    )
  );

drop policy if exists "episodes_update_admin" on public.episodes;
create policy "episodes_update_admin" on public.episodes
  for update using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "episodes_delete_owner_or_admin" on public.episodes;
create policy "episodes_delete_owner_or_admin" on public.episodes
  for delete using (
    public.is_admin()
    or exists (
      select 1 from public.series s
      where s.id = episodes.series_id and s.creator_id = auth.uid()
    )
  );

-- PAYMENTS
drop policy if exists "payments_select_own_or_admin" on public.payments;
create policy "payments_select_own_or_admin" on public.payments
  for select using (
    user_id = auth.uid() or public.is_admin()
  );

drop policy if exists "payments_insert_own_pending" on public.payments;
create policy "payments_insert_own_pending" on public.payments
  for insert with check (
    user_id = auth.uid() and status = 'pending'
  );

drop policy if exists "payments_admin_update" on public.payments;
create policy "payments_admin_update" on public.payments
  for update using (public.is_admin());

-- UNLOCKS (inserts happen server-side via service_role only)
drop policy if exists "unlocks_select_own_creator_or_admin" on public.unlocks;
create policy "unlocks_select_own_creator_or_admin" on public.unlocks
  for select using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1
      from public.episodes e
      join public.series s on s.id = e.series_id
      where e.id = unlocks.episode_id and s.creator_id = auth.uid()
    )
  );

-- PAYOUTS
drop policy if exists "payouts_select_own_or_admin" on public.payouts;
create policy "payouts_select_own_or_admin" on public.payouts
  for select using (
    creator_id = auth.uid() or public.is_admin()
  );

drop policy if exists "payouts_admin_insert" on public.payouts;
create policy "payouts_admin_insert" on public.payouts
  for insert with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. STORAGE BUCKET (private bucket for short episode clips)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'videos',
  'videos',
  false,
  52428800, -- 50 MB max per short clip on free tier
  array['video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do nothing;

drop policy if exists "videos_creator_upload" on storage.objects;
create policy "videos_creator_upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'videos'
    and public.is_creator_or_admin()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "videos_creator_or_admin_read" on storage.objects;
create policy "videos_creator_or_admin_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'videos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "videos_creator_or_admin_delete" on storage.objects;
create policy "videos_creator_or_admin_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'videos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- -----------------------------------------------------------------------------
-- 5. SEED DATA (2 creators, 3 series, 5 episodes each)
-- -----------------------------------------------------------------------------
-- Demo password for seeded creators (if signing in): DemoPass123!

do $$
declare
  c1_id uuid := '11111111-1111-4111-8111-111111111111';
  c2_id uuid := '22222222-2222-4222-8222-222222222222';
  s1_id uuid := 'aaaa1111-1111-4111-8111-111111111111';
  s2_id uuid := 'aaaa2222-2222-4222-8222-222222222222';
  s3_id uuid := 'aaaa3333-3333-4333-8333-333333333333';
begin
  -- Insert 2 seed creators into auth.users if they don't exist yet
  if not exists (select 1 from auth.users where id = c1_id) then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000',
      c1_id,
      'authenticated',
      'authenticated',
      'creator1@cinekart.demo',
      extensions.crypt('DemoPass123!', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"name":"Arafat Rahman","role":"creator","bkash_number":"01711000001"}'::jsonb,
      now(), now(), '', '', '', ''
    );
  end if;

  if not exists (select 1 from auth.users where id = c2_id) then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000',
      c2_id,
      'authenticated',
      'authenticated',
      'creator2@cinekart.demo',
      extensions.crypt('DemoPass123!', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"name":"Nusrat Jahan","role":"creator","bkash_number":"01811000002"}'::jsonb,
      now(), now(), '', '', '', ''
    );
  end if;

  -- Ensure profiles exist with creator role
  insert into public.profiles (id, name, role, bkash_number)
  values
    (c1_id, 'Arafat Rahman', 'creator', '01711000001'),
    (c2_id, 'Nusrat Jahan', 'creator', '01811000002')
  on conflict (id) do nothing;

  -- 3 Approved Series
  insert into public.series (id, creator_id, title, description, thumbnail_url, status)
  values
    (
      s1_id,
      c1_id,
      'Midnight Rickshaw',
      'A late-night rickshaw puller in Dhaka uncovers a forgotten envelope that changes five lives before sunrise.',
      'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=80',
      'approved'
    ),
    (
      s2_id,
      c1_id,
      'Rain on Rooftop 9',
      'Two strangers stuck on an old apartment rooftop during a monsoon storm realize they share the same secret.',
      'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=800&q=80',
      'approved'
    ),
    (
      s3_id,
      c2_id,
      'Tea Stall Chronicles',
      'Every evening at 7 PM, three friends meet at Mamun''s tea stall—until one of them vanishes without a trace.',
      'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=800&q=80',
      'approved'
    )
  on conflict (id) do nothing;

  -- 5 Episodes per Series (Ep 1-2 Free, Ep 3-5 Paid)
  insert into public.episodes (series_id, episode_number, title, video_url, video_source, price_bdt, is_free, status)
  values
    -- Series 1
    (s1_id, 1, 'The Unclaimed Bag', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4', 'url', 0, true, 'approved'),
    (s1_id, 2, 'Crossroads at Farmgate', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4', 'url', 0, true, 'approved'),
    (s1_id, 3, 'The Locked Phone', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4', 'url', 20, false, 'approved'),
    (s1_id, 4, 'Before Fajr', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4', 'url', 25, false, 'approved'),
    (s1_id, 5, 'First Light', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4', 'url', 30, false, 'approved'),
    -- Series 2
    (s2_id, 1, 'Thunder & Static', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4', 'url', 0, true, 'approved'),
    (s2_id, 2, 'Paper Boats', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4', 'url', 0, true, 'approved'),
    (s2_id, 3, 'The Old Key', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4', 'url', 15, false, 'approved'),
    (s2_id, 4, 'Stairwell Echoes', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4', 'url', 20, false, 'approved'),
    (s2_id, 5, 'Clear Sky', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4', 'url', 25, false, 'approved'),
    -- Series 3
    (s3_id, 1, '7 PM Regulars', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4', 'url', 0, true, 'approved'),
    (s3_id, 2, 'Empty Chair', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4', 'url', 0, true, 'approved'),
    (s3_id, 3, 'The Receipt', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4', 'url', 20, false, 'approved'),
    (s3_id, 4, 'Last Bus Home', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4', 'url', 20, false, 'approved'),
    (s3_id, 5, 'Back at the Stall', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4', 'url', 30, false, 'approved')
  on conflict (series_id, episode_number) do nothing;
end $$;

notify pgrst, 'reload schema';
