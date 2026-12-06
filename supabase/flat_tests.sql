-- FlatHunt — access tests for supabase/flat_schema.sql
--
-- How to run: Supabase → SQL Editor → paste this whole file → Run (after
-- flat_schema.sql). The result grid lists every check as PASS or FAIL; row 0 is
-- the summary. If anything FAILs, copy the FAIL rows (the detail column says
-- what came back).
--
-- Cast (all fake, created and removed by the test):
--   member   A   household H (creates it)
--   member   B   household H (joins with the code): the partner
--   outsider O   own household H2
--   loner    L   signed in, no Kitchen household at all
--   anon         signed out
--
-- What it checks:
--   * static: the 4 flat_ tables, RLS on each with the one "household members"
--     policy, exact grants (nothing for anon, no TRUNCATE etc.), updated_at
--     triggers, realtime for flat_listings and flat_questions only, composite
--     same-household foreign keys, and no Kitchen table got a flat policy or
--     trigger;
--   * A and B share everything: both read, write and delete every row of H;
--   * the check constraints: statuses, sources, amounts (D-02 fees included),
--     criteria as a JSON object of limited size (D-10), links, coordinates,
--     question origins, distance targets, duplicates;
--   * O cannot read, change or point at H's rows (composite FK, 23503);
--   * L and anon get nothing; a member who leaves H loses access;
--   * deleting a listing, a place and finally the household cascades.
--
-- Nothing is kept. The tests run inside one PL/pgSQL block whose subtransaction
-- is always rolled back at the end (a forced error, caught), so the fake users,
-- households and flat rows all disappear. The helper functions live in pg_temp
-- and vanish when the editor's session ends.
--
-- Users are impersonated the way PostgREST does it: `set local role
-- authenticated` (or anon) plus the request.jwt.claims setting that auth.uid()
-- reads. Same technique as Kitchen's supabase/tests.sql and HomeCafe's
-- supabase/cafe_tests.sql.

-- Switch to a user (p_uid) or to a signed-out caller (p_uid null).
create or replace function pg_temp.ft_as(p_uid uuid, p_role text default 'authenticated')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then json_build_object('role', p_role)
         else json_build_object('sub', p_uid, 'role', p_role) end::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
  if p_role = 'anon' then
    set local role anon;
  else
    set local role authenticated;
  end if;
end $$;

-- Back to the editor's own role.
create or replace function pg_temp.ft_admin()
returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Run a statement as the current role: 'ok <row count>' or 'error <sqlstate> <message>'.
-- On an error the subtransaction undoes the statement.
create or replace function pg_temp.ft_exec(p_sql text)
returns text language plpgsql as $$
declare
  n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return 'ok ' || n;
exception when others then
  return 'error ' || sqlstate || ' ' || sqlerrm;
end $$;

-- Run a query as the current role and return its first value as text
-- ('NULL' for null), or 'error <sqlstate> <message>'.
create or replace function pg_temp.ft_val(p_sql text)
returns text language plpgsql as $$
declare
  v text;
begin
  execute p_sql into v;
  return coalesce(v, 'NULL');
exception when others then
  return 'error ' || sqlstate || ' ' || sqlerrm;
end $$;

create or replace function pg_temp.ft_res(p_ok boolean, p_test text, p_detail text default null)
returns jsonb language sql as $$
  select jsonb_build_object('result', case when coalesce(p_ok, false) then 'PASS' else 'FAIL' end,
                            'test', p_test, 'detail', p_detail)
$$;

-- The helpers are called while impersonating anon / authenticated.
grant execute on function pg_temp.ft_as(uuid, text), pg_temp.ft_admin(), pg_temp.ft_exec(text),
                          pg_temp.ft_val(text), pg_temp.ft_res(boolean, text, text)
  to anon, authenticated;

create or replace function pg_temp.ft_run()
returns table (nr integer, outcome text, check_name text, detail text)
language plpgsql as $$
#variable_conflict use_column
declare
  u_a uuid := gen_random_uuid();   -- member, creates H
  u_b uuid := gen_random_uuid();   -- member, joins H
  u_o uuid := gen_random_uuid();   -- outsider: other household H2
  u_l uuid := gen_random_uuid();   -- signed in, no household
  h    uuid;
  h2   uuid;
  code_h text;
  p1 uuid;           -- place of H
  l1 uuid; l2 uuid;  -- listings of H
  lo uuid;           -- listing of H2
  q_own uuid; q_fixed uuid; q_auto uuid;
  s text;
  t text;
  big text;
  step text := 'start';
  log jsonb := '[]'::jsonb;
  flat_tables constant text[] := array['flat_places', 'flat_listings', 'flat_questions', 'flat_distances'];
begin
  begin
    -- -----------------------------------------------------------------------
    step := '0 static checks';
    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from unnest(%L::text[]) t where to_regclass('public.' || t) is null$q$,
      flat_tables));
    log := log || pg_temp.ft_res(s = 'NULL', 'all 4 flat_ tables exist', 'missing: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(c.relname, ', ') from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and c.relname like 'flat\_%' and not c.relrowsecurity$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'RLS is enabled on every flat_ table', 'tables without RLS: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(c.relname, ', ') from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm')
        and c.relname like 'flat\_%'
        and has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'anon has no privileges on any flat_ table', 'anon can use: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(c.relname, ', ') from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
        and c.relname like 'flat\_%'
        and has_table_privilege('authenticated', c.oid, 'truncate, references, trigger')$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'authenticated has no TRUNCATE/REFERENCES/TRIGGER on flat_', 'tables: ' || s);

    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from unnest(%L::text[]) t
      where not has_table_privilege('authenticated', ('public.' || t)::regclass, 'select')
         or not has_table_privilege('authenticated', ('public.' || t)::regclass, 'insert')
         or not has_table_privilege('authenticated', ('public.' || t)::regclass, 'update')
         or not has_table_privilege('authenticated', ('public.' || t)::regclass, 'delete')$q$,
      flat_tables));
    log := log || pg_temp.ft_res(s = 'NULL', 'authenticated has SELECT/INSERT/UPDATE/DELETE on every flat_ table', 'missing on: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname like 'flat\_%'
        and (has_function_privilege('anon', p.oid, 'execute')
             or has_function_privilege('authenticated', p.oid, 'execute'))$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'no flat_ function is callable by anon or authenticated', 'callable: ' || s);

    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from unnest(%L::text[]) t
      where (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t) <> 1
         or not exists (select 1 from pg_policies p
                        where p.schemaname = 'public' and p.tablename = t
                          and p.policyname = 'household members' and p.cmd = 'ALL'
                          and p.roles = array['authenticated']::name[]
                          and p.qual ilike '%%current_household()%%'
                          and p.with_check ilike '%%current_household()%%')$q$,
      flat_tables));
    log := log || pg_temp.ft_res(s = 'NULL', 'every flat_ table has exactly the one "household members" policy', 'tables: ' || s);

    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from unnest(%L::text[]) t
      where not exists (select 1 from pg_trigger g
                        where g.tgrelid = ('public.' || t)::regclass and g.tgname = t || '_updated_at'
                          and g.tgfoid = 'public.flat_set_updated_at()'::regprocedure::oid)$q$,
      flat_tables));
    log := log || pg_temp.ft_res(s = 'NULL', 'every flat_ table has its updated_at trigger', 'missing: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(p.tablename, ', ' order by p.tablename) from pg_publication_tables p
      where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename like 'flat\_%'$q$);
    log := log || pg_temp.ft_res(s = 'flat_listings, flat_questions',
      'realtime publishes exactly flat_listings and flat_questions', s);

    s := pg_temp.ft_val($q$
      select string_agg(schemaname || '.' || tablename || ' ' || policyname, ', ') from pg_policies
      where tablename not like 'flat\_%'
        and (policyname ilike '%flat%' or coalesce(qual, '') ilike '%flat\_%'
             or coalesce(with_check, '') ilike '%flat\_%')$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'no policy outside flat_ tables mentions flat', 'policies: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(g.tgrelid::regclass::text || ' ' || g.tgname, ', ') from pg_trigger g
      join pg_class c on c.oid = g.tgrelid
      join pg_proc p on p.oid = g.tgfoid
      where not g.tgisinternal and c.relname not like 'flat\_%'
        and (g.tgname like 'flat\_%' or p.proname like 'flat\_%')$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'no flat trigger on any Kitchen (non-flat_) table', 'triggers: ' || s);

    -- Every reference between flat_ tables is (household_id, x_id) and cascades.
    s := pg_temp.ft_val($q$
      select string_agg(c.conname, ', ' order by c.conname) from pg_constraint c
      where c.contype = 'f' and c.conrelid::regclass::text like 'flat\_%'
        and c.confrelid::regclass::text like 'flat\_%'
        and array_length(c.conkey, 1) = 2 and array_length(c.confkey, 1) = 2
        and (select a.attname from pg_attribute a where a.attrelid = c.conrelid and a.attnum = c.conkey[1]) = 'household_id'
        and (select a.attname from pg_attribute a where a.attrelid = c.confrelid and a.attnum = c.confkey[1]) = 'household_id'
        and c.confdeltype = 'c'$q$);
    log := log || pg_temp.ft_res(s = 'flat_distances_listing_fkey, flat_distances_place_fkey, flat_questions_listing_fkey',
      'the 3 flat_ -> flat_ foreign keys are composite (household_id first) and cascade', s);
    s := pg_temp.ft_val($q$
      select string_agg(c.conname, ', ') from pg_constraint c
      where c.contype = 'f' and c.conrelid::regclass::text like 'flat\_%'
        and c.confrelid::regclass::text like 'flat\_%'
        and (array_length(c.conkey, 1) <> 2
             or (select a.attname from pg_attribute a where a.attrelid = c.conrelid and a.attnum = c.conkey[1]) <> 'household_id')$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'no flat_ -> flat_ foreign key without household_id', s);

    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from unnest(%L::text[]) t
      where not exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public' and c.table_name = t and c.column_name = 'household_id'
                          and c.is_nullable = 'NO' and c.column_default ilike '%%current_household()%%')$q$,
      flat_tables));
    log := log || pg_temp.ft_res(s = 'NULL', 'household_id is not null default current_household() everywhere', 'tables: ' || s);

    s := pg_temp.ft_val($q$
      select string_agg(column_name, ', ' order by column_name) from information_schema.columns
      where table_schema = 'public' and table_name = 'flat_listings'
        and column_name in ('price', 'admin_fee', 'storage_fee', 'parking_fee', 'deposit', 'commission')$q$);
    log := log || pg_temp.ft_res(s = 'admin_fee, commission, deposit, parking_fee, price, storage_fee',
      'flat_listings has all cost columns incl. storage_fee and parking_fee (D-02)', s);

    s := pg_temp.ft_val($q$
      select is_nullable || ' ' || column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'flat_listings' and column_name = 'criteria'$q$);
    log := log || pg_temp.ft_res(s = 'NO ''{}''::jsonb', 'criteria is not null default {} (D-10)', s);

    -- -----------------------------------------------------------------------
    step := '1 fake users and households';
    insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                            created_at, updated_at)
    select '00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated',
           'flat-test-' || u || '@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()
    from unnest(array[u_a, u_b, u_o, u_l]) as u;

    perform pg_temp.ft_as(u_a);
    h := pg_temp.ft_val('select (public.create_household(''FT flat'')).id')::uuid;
    code_h := pg_temp.ft_val('select code from public.households');
    perform pg_temp.ft_as(u_b);
    s := pg_temp.ft_val(format('select (public.join_household(%L)).id', code_h));
    log := log || pg_temp.ft_res(s = h::text, 'fixture: B joins household H', s);
    perform pg_temp.ft_as(u_o);
    h2 := pg_temp.ft_val('select (public.create_household(''FT other'')).id')::uuid;
    log := log || pg_temp.ft_res(h is not null and h2 is not null and h <> h2, 'fixture: H and H2 exist and differ',
      coalesce(h::text, 'NULL') || ' / ' || coalesce(h2::text, 'NULL'));

    -- -----------------------------------------------------------------------
    step := '2 member A writes';
    perform pg_temp.ft_as(u_a);
    p1 := pg_temp.ft_val($q$
      insert into public.flat_places (name, lat, lng, position) values ('Testowe miejsce', 52.4064, 16.9252, 1)
      returning id$q$)::uuid;
    log := log || pg_temp.ft_res(p1 is not null, 'A adds a place', coalesce(p1::text, 'NULL'));

    l1 := pg_temp.ft_val($q$
      insert into public.flat_listings
        (url, source, title, photo_url, price, admin_fee, storage_fee, parking_fee, deposit, commission,
         area_m2, rooms, floor, floors_total, address, lat, lng, available_from, criteria,
         contact_name, contact_phone, notes, raw)
      values ('https://www.otodom.pl/pl/oferta/test-ID1', 'otodom', 'Mieszkanie z balkonem',
              'https://example.test/photo.jpg', 3500, 650, 150, 350, 7000, 0,
              68.5, 3, 2, 5, 'ul. Przykładowa 1', 52.40, 16.92, date '2027-01-15',
              '{"winda": {"v": "ok"}, "hala": {"v": "?", "note": "zapytać"}, "pietro": {"v": "ok", "value": 2}}',
              'Pani Ania', '+48 600 000 000', 'Zółć: ąęśćżźńół', '{"ad": {"id": 1}}')
      returning id$q$)::uuid;
    log := log || pg_temp.ft_res(l1 is not null, 'A adds a full listing (with storage_fee, parking_fee)', coalesce(l1::text, 'NULL'));

    s := pg_temp.ft_val(format($q$
      select household_id::text || ' ' || created_by::text || ' ' || status
      from public.flat_listings where id = %L$q$, l1));
    log := log || pg_temp.ft_res(s = h::text || ' ' || u_a::text || ' saved',
      'defaults: household_id = H, created_by = A, status = saved', s);

    l2 := pg_temp.ft_val($q$insert into public.flat_listings (address) values ('ul. Tylko Adres 2') returning id$q$)::uuid;
    log := log || pg_temp.ft_res(l2 is not null, 'a listing needs only an address (criteria defaults to {})',
      pg_temp.ft_val(format('select criteria::text from public.flat_listings where id = %L', l2)));

    q_own := pg_temp.ft_val(format($q$
      insert into public.flat_questions (listing_id, text, origin) values (%L, 'Czy można mieć kota?', 'own')
      returning id$q$, l1))::uuid;
    q_fixed := pg_temp.ft_val($q$
      insert into public.flat_questions (text, origin, position) values ('Na co wychodzi balkon?', 'fixed', 1)
      returning id$q$)::uuid;
    q_auto := pg_temp.ft_val(format($q$
      insert into public.flat_questions (listing_id, text, origin, criterion_key) values (%L, 'Hala garażowa?', 'auto', 'hala')
      returning id$q$, l1))::uuid;
    log := log || pg_temp.ft_res(q_own is not null and q_fixed is not null and q_auto is not null,
      'A adds an own, a fixed (no listing) and an auto question', concat_ws(' ', q_own, q_fixed, q_auto));

    s := pg_temp.ft_exec(format($q$
      insert into public.flat_distances (listing_id, poi_type, place_id, km) values (%L, 'place', %L, 1.2)$q$, l1, p1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'A adds a distance to a fixed place', s);
    s := pg_temp.ft_exec(format($q$
      insert into public.flat_distances (listing_id, poi_type, poi_name, poi_lat, poi_lng, walk_min, bike_min, car_min, km)
      values (%L, 'lidl', 'Lidl Testowa', 52.41, 16.93, 12, 5, 4, 0.9)$q$, l1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'A adds a distance to a Lidl', s);
    s := pg_temp.ft_exec(format($q$
      insert into public.flat_distances (listing_id, poi_type, poi_name, poi_kind, walk_min)
      values (%L, 'stop', 'Rondo Testowe', 'tram', 3)$q$, l1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'A adds a distance to a tram stop', s);

    -- -----------------------------------------------------------------------
    step := '3 member B shares everything';
    perform pg_temp.ft_as(u_b);
    s := pg_temp.ft_val($q$
      select (select count(*) from public.flat_places) || ' ' || (select count(*) from public.flat_listings) || ' '
          || (select count(*) from public.flat_questions) || ' ' || (select count(*) from public.flat_distances)$q$);
    log := log || pg_temp.ft_res(s = '1 2 3 3', 'B reads all of A''s rows (places listings questions distances)', s);

    -- B also tries to send an old updated_at: the trigger must overwrite it.
    s := pg_temp.ft_exec(format($q$
      update public.flat_listings
      set status = 'scheduled', viewing_at = timestamptz '2027-01-10 17:30+01', updated_at = timestamptz '1999-01-01',
          criteria = criteria || '{"balkon": {"v": "no"}}'
      where id = %L$q$, l1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'B schedules A''s listing and edits its criteria', s);
    s := pg_temp.ft_val(format('select (updated_at = now())::text from public.flat_listings where id = %L', l1));
    log := log || pg_temp.ft_res(s = 'true', 'the updated_at trigger sets now(), whatever the client sends', s);

    s := pg_temp.ft_exec(format($q$update public.flat_questions set answer = 'Tak', done = true where id = %L$q$, q_own));
    log := log || pg_temp.ft_res(s = 'ok 1', 'B answers A''s question', s);
    s := pg_temp.ft_exec(format('update public.flat_places set lat = 52.40, lng = 16.93 where id = %L', p1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'B moves A''s place', s);
    s := pg_temp.ft_exec(format('delete from public.flat_questions where id = %L', q_auto));
    log := log || pg_temp.ft_res(s = 'ok 1', 'B deletes A''s auto question', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (household_id, title) values (%L, 'Od B') $q$, h));
    log := log || pg_temp.ft_res(s = 'ok 1', 'B may send household_id = H explicitly', s);
    s := pg_temp.ft_val($q$select created_by::text from public.flat_listings where title = 'Od B'$q$);
    log := log || pg_temp.ft_res(s = u_b::text, 'created_by of B''s listing is B', s);
    s := pg_temp.ft_exec($q$delete from public.flat_listings where title = 'Od B'$q$);
    log := log || pg_temp.ft_res(s = 'ok 1', 'B deletes a listing', s);

    -- -----------------------------------------------------------------------
    step := '4 check constraints';
    perform pg_temp.ft_as(u_a);
    foreach t in array array[
      $q$insert into public.flat_listings (title, status) values ('x', 'bogus')$q$,
      $q$insert into public.flat_listings (title, source) values ('x', 'facebook')$q$,
      $q$insert into public.flat_listings (title, price) values ('x', -1)$q$,
      $q$insert into public.flat_listings (title, admin_fee) values ('x', -1)$q$,
      $q$insert into public.flat_listings (title, storage_fee) values ('x', -5)$q$,
      $q$insert into public.flat_listings (title, parking_fee) values ('x', -5)$q$,
      $q$insert into public.flat_listings (title, deposit) values ('x', -1)$q$,
      $q$insert into public.flat_listings (title, area_m2) values ('x', 0)$q$,
      $q$insert into public.flat_listings (title, rooms) values ('x', 0)$q$,
      $q$insert into public.flat_listings (title, floor, floors_total) values ('x', 5, 3)$q$,
      $q$insert into public.flat_listings (title, lat) values ('x', 52.4)$q$,
      $q$insert into public.flat_listings (title, lat, lng) values ('x', 95, 16)$q$,
      $q$insert into public.flat_listings (url) values ('javascript:alert(1)')$q$,
      $q$insert into public.flat_listings (title, photo_url) values ('x', 'data:image/png;base64,AAAA')$q$,
      $q$insert into public.flat_listings (title) values ('   ')$q$,
      $q$insert into public.flat_listings (title, criteria) values ('x', '[]')$q$,
      $q$insert into public.flat_listings (title, criteria) values ('x', '"ok"')$q$,
      $q$insert into public.flat_listings (title, raw) values ('x', '"text"')$q$,
      $q$insert into public.flat_listings (status) values ('saved')$q$,
      $q$insert into public.flat_questions (text, origin) values ('x', 'bogus')$q$,
      $q$insert into public.flat_questions (text, origin) values ('Bez oferty', 'own')$q$,
      $q$insert into public.flat_places (name, lat) values ('Pół punktu', 52.4)$q$,
      $q$insert into public.flat_places (name) values ('')$q$
    ] loop
      s := pg_temp.ft_exec(t);
      log := log || pg_temp.ft_res(s like 'error 23514%', 'rejected by a check: ' || t, s);
    end loop;

    -- listing-bound inserts (need l1)
    foreach t in array array[
      $q$insert into public.flat_questions (listing_id, text, origin) values (%L, 'Brak klucza', 'auto')$q$,
      $q$insert into public.flat_questions (listing_id, text, origin, criterion_key) values (%L, 'Klucz bez auto', 'own', 'winda')$q$,
      $q$insert into public.flat_questions (listing_id, text, origin, criterion_key) values (%L, 'Zły klucz', 'auto', 'Winda!')$q$,
      $q$insert into public.flat_questions (listing_id, text) values (%L, '')$q$,
      $q$insert into public.flat_distances (listing_id, poi_type) values (%L, 'place')$q$,
      $q$insert into public.flat_distances (listing_id, poi_type) values (%L, 'bogus')$q$,
      $q$insert into public.flat_distances (listing_id, poi_type, poi_kind) values (%L, 'lidl', 'tram')$q$,
      $q$insert into public.flat_distances (listing_id, poi_type, walk_min) values (%L, 'mall', -1)$q$
    ] loop
      s := pg_temp.ft_exec(format(t, l1));
      log := log || pg_temp.ft_res(s like 'error 23514%', 'rejected by a check: ' || t, s);
    end loop;

    s := pg_temp.ft_exec($q$insert into public.flat_listings (title, criteria) values ('x', null)$q$);
    log := log || pg_temp.ft_res(s like 'error 23502%', 'criteria cannot be null', s);

    select string_agg(md5(i::text), '') into big from generate_series(1, 700) i;   -- ~22 KB, barely compressible
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (title, criteria) values ('x', jsonb_build_object('notatka', jsonb_build_object('v', '?', 'note', %L)))$q$, big));
    log := log || pg_temp.ft_res(s like 'error 23514%', 'criteria over 16 KB is rejected (D-10)', left(s, 120));
    s := pg_temp.ft_exec($q$insert into public.flat_listings (title, criteria) values ('Kryteria OK', '{"winda": {"v": "ok"}, "klima": {"v": "no"}, "hala": {"v": "?", "note": "zapytać"}}')$q$);
    log := log || pg_temp.ft_res(s = 'ok 1', 'criteria object in the SPEC format is accepted', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (title, raw) values ('Raw duży', jsonb_build_object('html', %L))$q$, big));
    log := log || pg_temp.ft_res(s = 'ok 1', 'raw takes a ~22 KB parser payload', s);

    -- duplicates
    s := pg_temp.ft_exec($q$insert into public.flat_listings (url) values ('https://www.otodom.pl/pl/oferta/test-ID1')$q$);
    log := log || pg_temp.ft_res(s like 'error 23505%', 'the same ad URL twice in one household is rejected', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_questions (listing_id, text, origin, criterion_key) values (%1$L, 'Winda?', 'auto', 'winda'), (%1$L, 'Winda znowu?', 'auto', 'winda')$q$, l1));
    log := log || pg_temp.ft_res(s like 'error 23505%', 'one auto question per listing and criterion', s);
    s := pg_temp.ft_exec($q$insert into public.flat_questions (text, origin) values ('  na co wychodzi BALKON?  ', 'fixed')$q$);
    log := log || pg_temp.ft_res(s like 'error 23505%', 'no duplicate fixed question (case and spaces ignored)', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_questions (listing_id, text, origin) values (%L, 'Na co wychodzi balkon?', 'fixed')$q$, l1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'a fixed question may be copied onto a listing to keep its answer', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_distances (listing_id, poi_type, walk_min) values (%L, 'lidl', 20)$q$, l1));
    log := log || pg_temp.ft_res(s like 'error 23505%', 'one distance row per listing and target (lidl)', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_distances (listing_id, poi_type, place_id) values (%L, 'place', %L)$q$, l1, p1));
    log := log || pg_temp.ft_res(s like 'error 23505%', 'one distance row per listing and place', s);
    s := pg_temp.ft_exec($q$insert into public.flat_places (name) values ('  TESTOWE miejsce ')$q$);
    log := log || pg_temp.ft_res(s like 'error 23505%', 'no duplicate place name (case and spaces ignored)', s);
    s := pg_temp.ft_exec($q$insert into public.flat_places (name) values ('Bez współrzędnych')$q$);
    log := log || pg_temp.ft_res(s = 'ok 1', 'a place may wait for its coordinates', s);

    -- every status value from the SPEC is accepted
    s := pg_temp.ft_val($q$
      select string_agg(v, ', ') from unnest(array['saved', 'messaged', 'scheduled', 'viewed', 'rejected',
        'offer_made', 'offer_closed', 'inactive']) v
      where pg_temp.ft_exec(format('insert into public.flat_listings (title, status) values (%L, %L)', 'S ' || v, v)) <> 'ok 1'$q$);
    log := log || pg_temp.ft_res(s = 'NULL', 'each of the 8 statuses can be inserted', 'failed: ' || s);

    -- -----------------------------------------------------------------------
    step := '5 outsider O (other household)';
    perform pg_temp.ft_as(u_o);
    foreach t in array flat_tables loop
      s := pg_temp.ft_val(format('select count(*) from public.%I', t));
      log := log || pg_temp.ft_res(s = '0', 'O reads no rows in ' || t, s);
      s := pg_temp.ft_exec(format('update public.%I set updated_at = now() where household_id = %L', t, h));
      log := log || pg_temp.ft_res(s = 'ok 0', 'O updates no rows of H in ' || t, s);
      s := pg_temp.ft_exec(format('delete from public.%I where household_id = %L', t, h));
      log := log || pg_temp.ft_res(s = 'ok 0', 'O deletes no rows of H in ' || t, s);
    end loop;
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (household_id, title) values (%L, 'Podrzutek')$q$, h));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'O cannot insert a listing into H', s);

    lo := pg_temp.ft_val($q$insert into public.flat_listings (title) values ('Mieszkanie O') returning id$q$)::uuid;
    s := pg_temp.ft_val(format('select household_id::text from public.flat_listings where id = %L', lo));
    log := log || pg_temp.ft_res(s = h2::text, 'O''s own listing lands in H2', s);

    s := pg_temp.ft_exec(format($q$insert into public.flat_questions (listing_id, text) values (%L, 'Cudze?')$q$, l1));
    log := log || pg_temp.ft_res(s like 'error 23503%', 'O cannot attach a question to H''s listing (composite FK)', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_questions (household_id, listing_id, text) values (%L, %L, 'Cudze?')$q$, h, l1));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'O cannot write a question into H', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_distances (listing_id, poi_type, km) values (%L, 'lidl', 1)$q$, l1));
    log := log || pg_temp.ft_res(s like 'error 23503%', 'O cannot add a distance to H''s listing (composite FK)', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_distances (listing_id, poi_type, place_id) values (%L, 'place', %L)$q$, lo, p1));
    log := log || pg_temp.ft_res(s like 'error 23503%', 'O cannot measure against H''s place (composite FK)', s);
    s := pg_temp.ft_exec(format('update public.flat_listings set household_id = %L where id = %L', h, lo));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'O cannot move their listing into H', s);

    perform pg_temp.ft_as(u_a);
    s := pg_temp.ft_val(format('select count(*) from public.flat_listings where id = %L', lo));
    log := log || pg_temp.ft_res(s = '0', 'A does not see O''s listing', s);
    s := pg_temp.ft_exec(format('update public.flat_questions set listing_id = %L where id = %L', lo, q_own));
    log := log || pg_temp.ft_res(s like 'error 23503%', 'A cannot point a question at O''s listing (composite FK)', s);

    -- -----------------------------------------------------------------------
    step := '6 signed in without a household (L)';
    perform pg_temp.ft_as(u_l);
    s := pg_temp.ft_val('select coalesce(public.current_household()::text, ''none'')');
    log := log || pg_temp.ft_res(s = 'none', 'L has no household', s);
    foreach t in array flat_tables loop
      s := pg_temp.ft_val(format('select count(*) from public.%I', t));
      log := log || pg_temp.ft_res(s = '0', 'L reads no rows in ' || t, s);
      s := pg_temp.ft_exec(format('update public.%I set updated_at = now()', t));
      log := log || pg_temp.ft_res(s = 'ok 0', 'L updates no rows in ' || t, s);
    end loop;
    s := pg_temp.ft_exec($q$insert into public.flat_listings (title) values ('Bez domu')$q$);
    log := log || pg_temp.ft_res(s like 'error 42501%' or s like 'error 23502%', 'L cannot insert a listing (no household)', s);
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (household_id, title) values (%L, 'Bez domu')$q$, h));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'L cannot insert into H', s);
    s := pg_temp.ft_exec($q$insert into public.flat_questions (text, origin) values ('Bez domu?', 'fixed')$q$);
    log := log || pg_temp.ft_res(s like 'error 42501%' or s like 'error 23502%', 'L cannot add a fixed question', s);

    -- -----------------------------------------------------------------------
    step := '7 signed out (anon) and no user id';
    perform pg_temp.ft_as(null, 'anon');
    foreach t in array flat_tables loop
      s := pg_temp.ft_val(format('select count(*) from public.%I', t));
      log := log || pg_temp.ft_res(s like 'error 42501%', 'anon cannot read ' || t, s);
    end loop;
    s := pg_temp.ft_exec(format($q$insert into public.flat_listings (household_id, title) values (%L, 'Anon')$q$, h));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'anon cannot insert a listing', s);
    s := pg_temp.ft_exec(format('delete from public.flat_listings where id = %L', l1));
    log := log || pg_temp.ft_res(s like 'error 42501%', 'anon cannot delete a listing', s);

    perform pg_temp.ft_as(null, 'authenticated');
    foreach t in array flat_tables loop
      s := pg_temp.ft_val(format('select count(*) from public.%I', t));
      log := log || pg_temp.ft_res(s = '0', 'authenticated without a user id reads no rows in ' || t, s);
    end loop;

    -- -----------------------------------------------------------------------
    step := '8 a member who leaves loses access';
    perform pg_temp.ft_admin();
    delete from public.household_members where user_id = u_b;
    perform pg_temp.ft_as(u_b);
    s := pg_temp.ft_val('select count(*) from public.flat_listings');
    log := log || pg_temp.ft_res(s = '0', 'B outside H reads no listings', s);
    s := pg_temp.ft_exec(format($q$update public.flat_listings set status = 'rejected' where id = %L$q$, l1));
    log := log || pg_temp.ft_res(s = 'ok 0', 'B outside H changes no listing', s);
    perform pg_temp.ft_as(u_a);
    s := pg_temp.ft_val(format('select status from public.flat_listings where id = %L', l1));
    log := log || pg_temp.ft_res(s = 'scheduled', 'A still has the listing, unchanged', s);

    -- -----------------------------------------------------------------------
    step := '9 cascades';
    perform pg_temp.ft_as(u_a);
    s := pg_temp.ft_exec(format('delete from public.flat_places where id = %L', p1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'A deletes a place', s);
    s := pg_temp.ft_val(format($q$select count(*) from public.flat_distances where listing_id = %L and poi_type = 'place'$q$, l1));
    log := log || pg_temp.ft_res(s = '0', 'distances to the deleted place are gone', s);
    s := pg_temp.ft_exec(format('delete from public.flat_listings where id = %L', l1));
    log := log || pg_temp.ft_res(s = 'ok 1', 'A deletes a listing', s);
    s := pg_temp.ft_val(format($q$
      select (select count(*) from public.flat_questions where listing_id = %1$L)
          + (select count(*) from public.flat_distances where listing_id = %1$L)$q$, l1));
    log := log || pg_temp.ft_res(s = '0', 'its questions and distances are gone', s);
    s := pg_temp.ft_val(format('select count(*) from public.flat_questions where id = %L', q_fixed));
    log := log || pg_temp.ft_res(s = '1', 'the fixed Settings question stays', s);

    perform pg_temp.ft_admin();
    s := pg_temp.ft_exec(format('delete from public.households where id = %L', h));
    log := log || pg_temp.ft_res(s = 'ok 1', 'household H with all its FlatHunt data can be deleted (cascade)', s);
    s := pg_temp.ft_val(format($q$
      select string_agg(t, ', ') from (
        select 'flat_places' t, count(*) n from public.flat_places where household_id = %1$L
        union all select 'flat_listings', count(*) from public.flat_listings where household_id = %1$L
        union all select 'flat_questions', count(*) from public.flat_questions where household_id = %1$L
        union all select 'flat_distances', count(*) from public.flat_distances where household_id = %1$L
      ) x where n > 0$q$, h));
    log := log || pg_temp.ft_res(s = 'NULL', 'no flat_ rows of H are left', 'tables with rows: ' || s);
    s := pg_temp.ft_val(format('select count(*) from public.flat_listings where household_id = %L', h2));
    log := log || pg_temp.ft_res(s = '1', 'H2''s listing is untouched', s);

    -- -----------------------------------------------------------------------
    step := 'done';
    perform pg_temp.ft_admin();
    raise exception using errcode = 'FT001', message = 'roll back all test data';
  exception
    when sqlstate 'FT001' then
      null;   -- expected: everything above is rolled back
    when others then
      log := log || pg_temp.ft_res(false, 'test run stopped early at step: ' || step, sqlstate || ' ' || sqlerrm);
  end;

  perform pg_temp.ft_admin();

  return query
    select 0,
           case when count(*) filter (where e->>'result' = 'FAIL') = 0 then 'PASS' else 'FAIL' end,
           'SUMMARY',
           format('%s passed, %s failed', count(*) filter (where e->>'result' = 'PASS'),
                                           count(*) filter (where e->>'result' = 'FAIL'))
    from jsonb_array_elements(log) as e
    union all
    select x.i::integer, x.e->>'result', x.e->>'test', x.e->>'detail'
    from jsonb_array_elements(log) with ordinality as x(e, i)
    order by 1;
end $$;

select * from pg_temp.ft_run();
