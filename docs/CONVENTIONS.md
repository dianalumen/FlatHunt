# FlatHunt — konwencje przejęte z Kuchni i HomeCafe

Źródła (tylko do odczytu, 6.12.2026):
- HomeCafe `~/Documents/code/homecafe`, `main` = `5e3496b`. Jej `docs/CONVENTIONS.md` to pełny opis Kuchni (stan Kuchni `2dc1131`) i odsyłamy do niego zamiast przepisywać szczegóły.
- Kuchnia `~/Documents/code/kitchen`: źródło wzorców danych (`store.js`, `schema.sql`, `tests.sql`).

Zasada: **kopiujemy kod, nie wytyczne.** Gdy wzorzec Kuchni i HomeCafe się różni, bierzemy HomeCafe (nowsza i już dostosowana do wspólnego originu), chyba że niżej jest inaczej.

## 1. Co FlatHunt zmienia względem HomeCafe

| Rzecz | HomeCafe | FlatHunt |
| --- | --- | --- |
| Prefiks tabel i funkcji | `cafe_` | `flat_` |
| Pliki SQL | `supabase/cafe_schema.sql`, `cafe_tests.sql`, `cafe_seed.sql` | `supabase/flat_schema.sql`, `flat_tests.sql`, `flat_seed.sql` |
| `storageKey` sesji Supabase | `cafe.auth` | `hunt.auth` |
| Klucze `localStorage` (helper `store()` w `js/ui.js`) | `cafe.*` | `hunt.*` |
| Cache service workera | `PREFIX = "homecafe-"` | `PREFIX = "flathunt-"`, `CACHE = PREFIX + "vN"` |
| Kanał realtime | `cafe-<household_id>` | `flat-<household_id>` |
| Role | `cafe_profiles` + `cafe_role()` (barista / gość) | **brak ról**: model Kuchni, każdy członek domu czyta i zmienia wszystko |
| Routing | per rola (`js/barista/`, `js/guest/`) | jeden zestaw ekranów w `js/views/`, jeden plik na ekran |
| Kolory i font | kobalt, krem, Inter Tight + Caveat | Doorway: biel, `#F2F2F3`, czerń; Inter 400/600 (SPEC → Design) |
| `theme_color` | `#2B3FB0` | `#FFFFFF` |
| Adres | `dianalumen.github.io/HomeCafe/` | `dianalumen.github.io/FlatHunt/` |

## 2. Struktura repo

Vanilla HTML + CSS + JS (ES modules). Bez npm, bundlera i TypeScriptu. Działa z dowolnego statycznego serwera.

```
index.html              meta, manifest, modulepreload każdego modułu, preload config.js i supabase-js (poza ?demo)
app.js                  start (demo albo Supabase), bramki, realtime, rejestracja SW
styles.css              tokeny (--zmienne) + komponenty
sw.js                   network-first, tylko GET i ten sam origin, cache z własnym prefiksem
manifest.webmanifest    id/start_url/scope "./", standalone, portrait, ikony any + maskable
config.example.js       window.APP_CONFIG = { url, key } z placeholderami; config.js w .gitignore
i18n/pl.js              wszystkie teksty UI (klucze angielskie, wartości polskie)
icons/                  icon.svg, icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png
js/                     ui.js, i18n.js, state.js, backend.js, demo.js, gates.js, shared/ (router, nav, screen, geo)
js/data/                warstwa danych ekranów (listings.js …), to samo API dla Supabase i ?demo
js/views/               jeden plik na ekran: { mount(root, params), update?, unmount?, tab? }
js/criteria.js          lista kryteriów (klucz, nazwa, sekcja, typ, waga, próg)
supabase/               flat_schema.sql (idempotentny), flat_tests.sql, flat_seed.sql, functions/ (wersja 2)
tests/                  strony HTML z testami w przeglądarce (nie są wdrażane)
tools/                  make_icons.py (bez zależności)
docs/                   SPEC, PLAN, CONVENTIONS, DISCREPANCIES, PROGRESS, SETUP-DB, raporty testów
.github/workflows/pages.yml
```

- Nowy moduł ładowany od startu dopisuje się w: allow-liście workflow (jeśli to nowy katalog), `SHELL` w `sw.js` (+ podbić `CACHE`), `modulepreload` w `index.html`. Ekrany z `js/views/` mogą trafiać do cache przy pierwszym załadowaniu, jak ekrany ról w HomeCafe.
- Warstwa danych za jednym interfejsem: `sbBackend(sb)` i `demoBackend()` mają to samo API. Ekrany wołają `js/data/*`, nigdy `sb.from(...)` bezpośrednio. Mapowanie `fromRow`/`toRow` (snake_case ↔ camelCase) w jednym miejscu, `must()` zamienia `{data,error}` w wyjątek.
- Tryb `?demo`: cała apka na danych przykładowych, nic się nie zapisuje, `config.js` i supabase-js nie są ładowane. Każdy PR aktualizuje demo.
- Każdy tekst z bazy przez `esc()` przed `innerHTML`. Linki zewnętrzne (ogłoszenie, Google Maps) tylko `http(s):`, `rel="noopener noreferrer"`, `target="_blank"`.
- Animacje tylko `transform` i `opacity`, `prefers-reduced-motion: reduce` je wyłącza. `?debug` pokazuje nakładkę z rozmiarem viewportu i buildem.

## 3. Logowanie i sesja

- Supabase Auth, email + hasło, te same konta co w Kuchni. Ekrany: logowanie, „Nie pamiętam hasła”, ustawienie nowego hasła (`PASSWORD_RECOVERY`). **Bez rejestracji.**
- supabase-js `2.57.4` jako UMD: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.js`, ten sam URL w `app.js` i w preload w `index.html`.
- `createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "hunt.auth" } })`.
- Dostęp: zalogowany bez domu w Kuchni (`current_household()` = null) widzi zero wierszy. UI pokazuje wtedy bramkę „Dołącz do domu w Kuchni”, nie tworzy domu sam.
- Po powrocie z linku mailowego `stripAuthHash()` czyści token z paska adresu.

## 4. SQL, RLS i nazewnictwo

- Jeden idempotentny `supabase/flat_schema.sql`, uruchamiany ręcznie w *Supabase → SQL Editor* projektu Kuchni. `create table if not exists`, `create or replace function`, `drop policy if exists` + `create policy`, realtime w bloku `DO` sprawdzającym `pg_publication_tables`. Nic nie usuwa danych.
- Tylko obiekty z prefiksem `flat_`. Żadnych `alter` na tabelach Kuchni, żadnych polityk na jej tabelach. Czytamy tylko `public.current_household()`.
- Kolumny standardowe: `id uuid primary key default gen_random_uuid()`, `household_id uuid not null default public.current_household() references public.households(id) on delete cascade`, `created_by uuid default auth.uid() references auth.users on delete set null`, `created_at`/`updated_at timestamptz not null default now()` (własny trigger `flat_set_updated_at()`, jak `cafe_set_updated_at()` w HomeCafe).
- `snake_case`, tabele w liczbie mnogiej, enumy jako `check (… in (…))` z wartościami po angielsku, walidacja długości i zakresów w `check`.
- Jedna polityka na tabelę: `"household members" for all to authenticated using/with check (household_id = (select public.current_household()))`.
- `revoke all … from public, anon, authenticated` przed `grant select, insert, update, delete … to authenticated`. Nic dla `anon`.
- Referencje w obrębie domu złożonym FK `(household_id, listing_id) → flat_listings (household_id, id)`, bo kontrola FK omija RLS.
- RPC (jeśli będą): `security definer set search_path = public`, `auth.uid() is null → raise exception 'NOT_SIGNED_IN'`, parametry `p_…`, błędy jako krótkie kody tłumaczone w UI, `revoke execute … from public, anon`.
- Testy: `supabase/flat_tests.sql` w stylu `cafe_tests.sql` (podszywanie pod JWT przez `set local role` + `request.jwt.claims`, siatka PASS/FAIL, wszystko wycofywane).

## 5. Deploy

- GitHub Pages ze źródłem GitHub Actions. `pages.yml` skopiowany z HomeCafe: `push` na `main` + `workflow_dispatch`, sprawdzenie niepustych `SUPABASE_URL` i `SUPABASE_KEY`, kopiowanie jawnej allow-listy do `_site`, zapis `_site/config.js` przez `printf`. `supabase/`, `docs/`, `tools/`, `tests/` nie są publikowane.
- Sekrety repo FlatHunt: `SUPABASE_URL`, `SUPABASE_KEY` (publishable/anon; te same wartości co w Kuchni). ⏸
- Merge do `main` = deploy.

## 6. i18n i teksty

- `i18n/pl.js` + `t("key", {…})`, liczba mnoga `[one, few, many]`, `fmtNum`, `fmtDay`. Żadnych tekstów na sztywno w kodzie.
- Ceny: `fmtPrice` w stylu `4 750 zł` (spacja niełamliwa jako separator tysięcy, `pl-PL`).
- Język repo: kod, komentarze, SQL, commity, nazwy gałęzi po angielsku; `docs/` i teksty UI po polsku.

## 7. Testy i uruchamianie

- Lokalnie: `python3 -m http.server 8000` w katalogu repo, potem `http://localhost:8000/?demo`.
- Testy JS: `tests/*.html` z mini-runnerem `check(label, got, want)` (jak w HomeCafe, `tests/runner.js`). Nie są wdrażane.
- Sprawdzenie wizualne zawsze przy 375 px w `?demo`.
- SW rejestruje się tylko na `https:`, więc lokalnie zmiany widać po odświeżeniu.
