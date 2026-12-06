# FlatHunt — postęp kroku 1 (baza i RLS)

Gałąź `step-1-db` (od `step-0-docs`), worktree `.claude/worktrees/step-1-db`. Krok 2 idzie równolegle w `step-2-skeleton`, więc ten krok dotyka tylko `supabase/` i `docs/`, a ten plik jest osobny od `PROGRESS.md`.

## Zrobione (6.12.2026)

| Plik | Co |
|---|---|
| `supabase/flat_schema.sql` | 4 tabele `flat_*`, RLS przez `current_household()`, `revoke all` + grant CRUD dla `authenticated`, trigger `flat_set_updated_at()`, realtime dla `flat_listings` i `flat_questions`, złożone FK w obrębie domu, enumy jako `check`, `criteria` wg D-10. Idempotentny, niczego nie usuwa |
| `supabase/flat_tests.sql` | 133 sprawdzenia w stylu `cafe_tests.sql`: dwóch członków (A, B), inny dom (O), bez domu (L), anon, wyjście z domu, kaskady. Wszystko wycofywane |
| `supabase/flat_seed.sql` | Happa to Mame i Centrum (współrzędne do wpisania albo później w Ustawieniach) + 4 stałe pytania ze SPEC. Dom wybierany po e-mailu |
| `docs/SETUP-DB.md` | kolejność w SQL Editorze, oczekiwane wyniki, skrót schematu, kody błędów dla UI |

**Nie sprawdzono na żywej bazie.** Na tym Macu nie ma Postgresa, więc SQL nie był uruchomiony. Pierwsze uruchomienie to krok ⏸ po Twojej stronie (SETUP-DB, kroki 1–3), a przegląd robi 1T.

## Decyzje podjęte w kroku (do przejrzenia w 1T)

Rzeczy, których SPEC nie przesądzał:

- `flat_listings.source`: `otodom` / `olx` / `other`, domyślnie `other`.
- Do zapisu oferty wystarczy jedno z pól `url`, `title`, `address`. Wszystkie liczby są opcjonalne (formularz v1 jest ręczny).
- Unikalny indeks `(household_id, url)`: ten sam link w domu tylko raz, UI dostaje `23505` i może pokazać „już zapisane”.
- `floor`: od -1 (suterena) do 99, 0 to parter. `floor <= floors_total`, gdy oba są podane.
- Linki (`url`, `photo_url`) tylko `http(s)://` bez spacji, do 2000 znaków. Druga linia obrony obok `esc()` i filtra w UI.
- `contact_phone` sprawdza tylko długość (1–40 znaków, ludzie dopisują „po 17”). Link `tel:` musi czyścić UI.
- `raw`: obiekt albo tablica JSON do 512 KB.
- `flat_questions`: dodane `criterion_key` (wymagany dla `auto`, unikalny na ofertę) i `position`. Stałe pytanie ma `listing_id = null` i `origin = 'fixed'`. Dozwolona jest też kopia stałego pytania przypięta do oferty, żeby zapisać odpowiedź per mieszkanie; krok 6 może z tego skorzystać albo nie. Stałe pytania bez duplikatów (wielkość liter i spacje bez znaczenia).
- `flat_places`: `lat`/`lng` mogą być puste (oba albo żadne), bo SPEC mówi „ustawiony raz w ustawieniach”. Seed nie zgaduje współrzędnych, bo adresy nie są nigdzie zapisane. Dodane `name_key` (bez duplikatów) i `position`.
- `flat_distances` (v2): `poi_type` `lidl` / `mall` / `stop` / `place`. `place_id` jest wymagany wtedy i tylko wtedy, gdy `place`. Złożony FK do `flat_places` ma kaskadę. `poi_kind` (`bus` / `tram`) tylko dla przystanku, bo SPEC chce typ przystanku. Jeden wiersz na ofertę i cel (`nulls not distinct`, Postgres 15+).
- Wszystkie FK `flat_ → flat_` mają `on delete cascade`. Nie ma kluczy „w użyciu” jak w HomeCafe, więc usunięcie całego domu działa bez kluczy odroczonych.
- `flat_places` i `flat_distances` nie są w realtime (zmieniają się rzadko). Gdyby krok 6 chciał na żywo widzieć zmianę miejsc z drugiego telefonu, wystarczy dopisać tabelę do bloku realtime.

## Dla kolejnych kroków

- Krok 2/3 (`js/data/listings.js`): nazwy kolumn jak w `flat_schema.sql`. `household_id` i `created_by` nie są wysyłane (domyślne). `totalPrice()` = `price + admin_fee + storage_fee + parking_fee`, gdzie `null` liczy się jako 0.
- Krok 4: pytania `auto` zapisywać z `criterion_key`. Duplikat daje `23505`, więc wygodny jest `upsert` z `onConflict` albo pominięcie istniejących. Uwaga: indeks jest częściowy (`where origin = 'auto'`), a PostgREST `on_conflict` nie przyjmuje warunku indeksu. Prościej jest najpierw odczytać istniejące klucze.
- Krok 6: stałe pytania to `flat_questions` z `listing_id is null`, posortowane po `position`. Stałe miejsca to `flat_places`.

## Co dalej

1. ⏸ Ty: SETUP-DB, kroki 1–3 w SQL Editorze. Wklej do sesji wiersze `FAIL`, jeśli jakieś będą.
2. Krok 1T (Sonnet 5.5 · high): przegląd i raport w `docs/TEST-1T.md`.
3. PR `step-1-db` → `main` dopiero po decyzji o kolejności scalania z krokiem 0 (gałąź `step-1-db` zawiera commity `step-0-docs`).
