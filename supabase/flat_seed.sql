-- FlatHunt — fixed places and standing viewing questions
--
-- Run in the Supabase SQL Editor AFTER flat_schema.sql (docs/SETUP-DB.md,
-- step 3). The SQL Editor has no signed-in user, so the household is found by
-- e-mail: put the e-mail of one member of the household into v_email below.
--
-- What it adds to that household:
--   * flat_places: "Happa to Mame" and "Centrum". Coordinates are optional
--     here: fill in the four numbers below (Google Maps → right-click the
--     place → the first menu line is "lat, lng"), or leave them null and set
--     the places later in the app's Settings;
--   * flat_questions: the 4 standing questions from docs/SPEC.md (origin
--     'fixed', no listing).
--
-- Idempotent: a place with the same name is kept (only its coordinates are
-- updated, and only when you filled them in here); a question with the same
-- text is skipped. Running it again, or after editing in the app, adds no
-- duplicates. Names and questions are user data, so they are Polish.

do $$
declare
  -- ↓↓↓ fill in ↓↓↓
  v_email     constant text := 'ty@example.com';
  v_happa_lat constant double precision := null;   -- e.g. 52.4064
  v_happa_lng constant double precision := null;   -- e.g. 16.9252
  v_centr_lat constant double precision := null;
  v_centr_lng constant double precision := null;
  -- ↑↑↑ fill in ↑↑↑
  v_household uuid;
begin
  if lower(v_email) like '%@example.com' then
    raise exception 'Put your e-mail into v_email at the top of flat_seed.sql';
  end if;

  select m.household_id into v_household
  from auth.users u
  join public.household_members m on m.user_id = u.id
  where lower(u.email) = lower(trim(v_email));

  if v_household is null then
    raise exception 'No Kitchen household for %: join or create one in Kitchen first', v_email;
  end if;

  insert into public.flat_places (household_id, name, lat, lng, position)
  values
    (v_household, 'Happa to Mame', v_happa_lat, v_happa_lng, 1),
    (v_household, 'Centrum',       v_centr_lat, v_centr_lng, 2)
  on conflict (household_id, name_key) do update
    set lat = excluded.lat, lng = excluded.lng
    where excluded.lat is not null;

  insert into public.flat_questions (household_id, listing_id, text, origin, position)
  select v_household, null, q.text, 'fixed', q.position
  from (values
    (1, 'Czy słychać ulicę przy zamkniętych oknach?'),
    (2, 'Na co wychodzi balkon?'),
    (3, 'Jakie są zapisy o wypowiedzeniu?'),
    (4, 'Czy właściciel może zabrać część mebli?')
  ) as q (position, text)
  where not exists (
    select 1 from public.flat_questions f
    where f.household_id = v_household and f.listing_id is null
      and lower(trim(f.text)) = lower(trim(q.text)));
end
$$;

select 'place' as kind, name as text, lat, lng, position
from public.flat_places
union all
select 'question', text, null, null, position
from public.flat_questions
where listing_id is null
order by kind, position;
