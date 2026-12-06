-- FlatHunt — database schema (Supabase, Postgres 15 or newer)
--
-- The single source of truth for FlatHunt's part of the database. FlatHunt
-- shares the Supabase project (and the accounts) with Kitchen and HomeCafe, so
-- this file lives next to Kitchen's supabase/schema.sql and must run AFTER it.
--
-- Run the whole file in the Supabase SQL Editor. It is idempotent: running it
-- again creates what is missing, replaces functions and policies, and never
-- drops a table or deletes data.
--
-- Hard rules (docs/CONVENTIONS.md §4, docs/DISCREPANCIES.md D-01):
--   * every object here starts with flat_ (tables, functions, indexes,
--     triggers; policies live on flat_ tables only);
--   * nothing here alters, drops or adds policies to a Kitchen object. Kitchen
--     objects are only referenced: current_household() is called and the
--     household_id foreign keys point at households(id).
--
-- Access model (docs/SPEC.md "Model danych"): no roles. Every member of the
-- signed-in user's Kitchen household reads and writes every flat_ row of that
-- household; nobody else sees anything:
--   * every table: household_id default current_household(), RLS with one
--     "household members" policy, explicit grants to authenticated, nothing
--     for anon;
--   * signed in without a Kitchen household (current_household() is null):
--     zero rows, every write fails;
--   * references between flat_ tables use composite foreign keys
--     (household_id, x_id) -> (household_id, id), because foreign key checks
--     bypass RLS: a row can never point at another household's listing or place.
--
-- Money (D-02): total price = price + admin_fee + storage_fee + parking_fee,
-- empty = 0. The sum is computed in one place, totalPrice() in
-- js/data/listings.js, not in the database. deposit and commission are one-off
-- costs, shown separately.
--
-- criteria (D-10): one jsonb object per listing, keys defined by js/criteria.js,
-- e.g. {"winda": {"v": "ok"}, "pietro": {"v": "ok", "value": 2}}. The database
-- checks only that it is an object of reasonable size, so a new criterion
-- needs no migration.
--
-- After any change to this file, run supabase/flat_tests.sql.


-- ---------------------------------------------------------------------------
-- 0. Prerequisites: Kitchen's schema must already be there
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regprocedure('public.current_household()') is null
     or to_regclass('public.households') is null
     or to_regclass('public.household_members') is null then
    raise exception 'Kitchen schema not found: run Kitchen''s supabase/schema.sql first';
  end if;
end
$$;


-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------

-- updated_at on every update; the client uses (id, updated_at) to skip the
-- realtime echo of its own writes. FlatHunt's own copy, so that Kitchen's
-- set_updated_at() and HomeCafe's cafe_set_updated_at() are never touched.
create or replace function public.flat_set_updated_at()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end
$$;


-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

-- Fixed places that every listing is measured against (Happa to Mame, the
-- centre). Set once in Settings. lat/lng may stay empty until then (both or
-- neither); a place without coordinates is simply skipped by the distances.
create table if not exists public.flat_places (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household()
               references public.households (id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 60),
  name_key     text generated always as (lower(trim(name))) stored,
  lat          double precision check (lat between -90 and 90),
  lng          double precision check (lng between -180 and 180),
  position     integer not null default 0 check (position between 0 and 1000),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,  -- display only
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint flat_places_coords_check check ((lat is null) = (lng is null)),
  unique (household_id, id)   -- target of the same-household foreign keys below
);

create unique index if not exists flat_places_name_key_idx
  on public.flat_places (household_id, name_key);

-- A flat. Only url, title or address is needed to save one (v1 has no parser,
-- everything is typed into the form). Amounts are PLN per month except deposit
-- and commission (one-off). floor 0 = ground floor, -1 = souterrain.
-- Status order is suggested by the UI only (D-03): any listed value is allowed.
create table if not exists public.flat_listings (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null default public.current_household()
                 references public.households (id) on delete cascade,
  url            text check (char_length(url) <= 2000 and url ~* '^https?://[^[:space:]]+$'),
  source         text not null default 'other' check (source in ('otodom', 'olx', 'other')),
  title          text check (char_length(trim(title)) between 1 and 200),
  photo_url      text check (char_length(photo_url) <= 2000 and photo_url ~* '^https?://[^[:space:]]+$'),
  price          numeric(10, 2) check (price >= 0 and price < 1000000),          -- rent
  admin_fee      numeric(10, 2) check (admin_fee >= 0 and admin_fee < 1000000),  -- czynsz administracyjny
  storage_fee    numeric(10, 2) check (storage_fee >= 0 and storage_fee < 1000000),  -- komórka, if offered (D-02)
  parking_fee    numeric(10, 2) check (parking_fee >= 0 and parking_fee < 1000000),  -- parking, if offered (D-02)
  deposit        numeric(10, 2) check (deposit >= 0 and deposit < 10000000),
  commission     numeric(10, 2) check (commission >= 0 and commission < 10000000),
  area_m2        numeric(6, 2) check (area_m2 > 0 and area_m2 < 1000),
  rooms          smallint check (rooms between 1 and 20),
  floor          smallint check (floor between -1 and 99),
  floors_total   smallint check (floors_total between 0 and 99),
  address        text check (char_length(trim(address)) between 1 and 300),
  lat            double precision check (lat between -90 and 90),
  lng            double precision check (lng between -180 and 180),
  available_from date,
  status         text not null default 'saved'
                 check (status in ('saved', 'messaged', 'scheduled', 'viewed', 'rejected',
                                   'offer_made', 'offer_closed', 'inactive')),
  criteria       jsonb not null default '{}'::jsonb,
  viewing_at     timestamptz,   -- shown in Europe/Warsaw (D-06)
  contact_name   text check (char_length(trim(contact_name)) between 1 and 100),
  contact_phone  text check (char_length(trim(contact_phone)) between 1 and 40),
  notes          text check (char_length(notes) <= 5000),
  raw            jsonb,         -- parser output (v2), kept to re-map old listings
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,  -- display only
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint flat_listings_coords_check check ((lat is null) = (lng is null)),
  constraint flat_listings_floor_vs_total_check check (floor is null or floors_total is null or floor <= floors_total),
  constraint flat_listings_identity_check check (url is not null or title is not null or address is not null),
  unique (household_id, id)
);

-- criteria and raw (D-10): named constraints, re-created on every run so a
-- change of the limits reaches existing databases too.
alter table public.flat_listings drop constraint if exists flat_listings_criteria_check;
alter table public.flat_listings add constraint flat_listings_criteria_check
  check (jsonb_typeof(criteria) = 'object' and pg_column_size(criteria) < 16384);
alter table public.flat_listings drop constraint if exists flat_listings_raw_check;
alter table public.flat_listings add constraint flat_listings_raw_check
  check (raw is null or (jsonb_typeof(raw) in ('object', 'array') and pg_column_size(raw) < 524288));

create index if not exists flat_listings_household_status_idx
  on public.flat_listings (household_id, status);
create index if not exists flat_listings_viewing_idx
  on public.flat_listings (household_id, viewing_at) where viewing_at is not null;
-- The same ad cannot be saved twice in one household (23505 -> "already saved").
create unique index if not exists flat_listings_url_idx
  on public.flat_listings (household_id, url) where url is not null;

-- Questions for a viewing.
--   origin 'fixed': a standing question from Settings (listing_id null), or a
--                   copy of one attached to a listing to record its answer;
--   origin 'own':   a question or note typed for one listing;
--   origin 'auto':  a missing / "?" criterion, written by js/criteria.js;
--                   criterion_key says which, one row per listing and key.
create table if not exists public.flat_questions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.current_household()
                references public.households (id) on delete cascade,
  listing_id    uuid,   -- null = fixed question from Settings
  text          text not null check (char_length(trim(text)) between 1 and 500),
  answer        text check (char_length(answer) <= 2000),
  origin        text not null default 'own' check (origin in ('auto', 'own', 'fixed')),
  criterion_key text check (criterion_key ~ '^[a-z0-9_]{1,40}$'),
  done          boolean not null default false,
  position      integer not null default 0 check (position between 0 and 10000),
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,  -- display only
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint flat_questions_scope_check check (listing_id is not null or origin = 'fixed'),
  constraint flat_questions_auto_key_check check ((origin = 'auto') = (criterion_key is not null)),
  constraint flat_questions_listing_fkey foreign key (household_id, listing_id)
    references public.flat_listings (household_id, id) on delete cascade,
  unique (household_id, id)
);

create index if not exists flat_questions_listing_idx
  on public.flat_questions (household_id, listing_id, position);
-- One auto question per listing and criterion (step 4 upserts / skips on 23505).
create unique index if not exists flat_questions_auto_idx
  on public.flat_questions (household_id, listing_id, criterion_key) where origin = 'auto';
-- No duplicate fixed questions in Settings (case and outer spaces ignored).
create unique index if not exists flat_questions_fixed_text_idx
  on public.flat_questions (household_id, lower(trim(text))) where listing_id is null;

-- Computed distances (v2, Edge Function "distances"). One row per listing and
-- target: the nearest Lidl, mall and stop (poi_type), or a fixed place
-- (poi_type 'place' + place_id). Minutes are by route, km is the walking route
-- (or the straight line when no route was computed).
create table if not exists public.flat_distances (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household()
               references public.households (id) on delete cascade,
  listing_id   uuid not null,
  poi_type     text not null check (poi_type in ('lidl', 'mall', 'stop', 'place')),
  place_id     uuid,
  poi_name     text check (char_length(trim(poi_name)) between 1 and 120),
  poi_kind     text check (poi_kind in ('bus', 'tram')),   -- stops only
  poi_lat      double precision check (poi_lat between -90 and 90),
  poi_lng      double precision check (poi_lng between -180 and 180),
  walk_min     integer check (walk_min between 0 and 1440),
  bike_min     integer check (bike_min between 0 and 1440),
  car_min      integer check (car_min between 0 and 1440),
  km           numeric(7, 2) check (km >= 0 and km < 1000),
  computed_at  timestamptz not null default now(),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,  -- display only
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint flat_distances_place_check check ((poi_type = 'place') = (place_id is not null)),
  constraint flat_distances_kind_check check (poi_kind is null or poi_type = 'stop'),
  constraint flat_distances_coords_check check ((poi_lat is null) = (poi_lng is null)),
  constraint flat_distances_listing_fkey foreign key (household_id, listing_id)
    references public.flat_listings (household_id, id) on delete cascade,
  constraint flat_distances_place_fkey foreign key (household_id, place_id)
    references public.flat_places (household_id, id) on delete cascade,
  unique (household_id, id)
);

create unique index if not exists flat_distances_target_idx
  on public.flat_distances (household_id, listing_id, poi_type, place_id) nulls not distinct;
create index if not exists flat_distances_place_idx
  on public.flat_distances (household_id, place_id) where place_id is not null;


-- ---------------------------------------------------------------------------
-- 3. RLS, grants, updated_at triggers and realtime
-- ---------------------------------------------------------------------------
-- One policy per table, the Kitchen model: every member of the household reads
-- and writes everything. current_household() is wrapped in (select ...) so the
-- planner runs it once per statement. A signed-in user without a household
-- gets null, so the policy is false for them.

do $$
declare
  t text;
begin
  foreach t in array array['flat_places', 'flat_listings', 'flat_questions', 'flat_distances'] loop
    execute format('alter table public.%I enable row level security', t);
    -- Exact privileges on every run: nothing for anon/public, no TRUNCATE,
    -- REFERENCES or TRIGGER for anyone.
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "household members" on public.%I', t);
    execute format(
      'create policy "household members" on public.%I for all to authenticated '
      'using (household_id = (select public.current_household())) '
      'with check (household_id = (select public.current_household()))', t);
    execute format(
      'create or replace trigger %I before update on public.%I '
      'for each row execute function public.flat_set_updated_at()', t || '_updated_at', t);
  end loop;
end
$$;

-- Realtime: listings and questions, so one phone sees the other's changes at
-- once (channel flat-<household_id> in the client). Realtime applies the same
-- RLS per subscriber. DELETE events carry only the id.
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'publication supabase_realtime not found; skipping realtime setup';
    return;
  end if;
  foreach t in array array['flat_listings', 'flat_questions'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;


-- ---------------------------------------------------------------------------
-- 4. Function privileges
-- ---------------------------------------------------------------------------
-- Supabase grants EXECUTE on new functions to anon by default: take it back.
-- The trigger function runs as part of the update, it needs no grant.

revoke execute on function public.flat_set_updated_at() from public, anon, authenticated;
