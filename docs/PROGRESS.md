# FlatHunt — postęp

Następna sesja startuje od: `CLAUDE.md` + `docs/PLAN.md` + ten plik + `docs/CONVENTIONS.md` + `docs/DISCREPANCIES.md`, nie od historii czatu.

## Krok 0 zrobiony (6.12.2026)

Gałąź `step-0-docs`. Tylko dokumenty, bez kodu apki.

- Repo `dianalumen/FlatHunt` było puste (publiczne). Klon w `~/Documents/code/flathunt`. Lokalny `main` ma jeden commit z `.gitignore` (`config.js`, `.DS_Store`, `.claude/worktrees/`).
- Plan z dokumentu https://claude.ai/artifact/Qae2EUbAXDAJDATwMQ955Z poprawiony pod Kuchnię i zapisany jako `docs/SPEC.md`; plan sesji jako `docs/PLAN.md`.
- `docs/CONVENTIONS.md`: różnice względem HomeCafe (prefiksy `flat_`, `hunt.auth`, `hunt.*`, `flathunt-vN`, kanał `flat-<id>`, brak ról) i skrót wzorców. Szczegóły Kuchni w `homecafe/docs/CONVENTIONS.md`.
- `docs/DISCREPANCIES.md`: 10 otwartych punktów, w tym 2 do decyzji (D-01 dom w Kuchni, D-02 cena łącznie).
- Kuchnia i HomeCafe czytane tylko do odczytu, nic w nich nie zmieniono.

## Decyzje (6.12.2026)

1. **D-01** Wspólny projekt Supabase, oboje w jednym domu w Kuchni: TAK.
2. **D-02** Cena łącznie = czynsz najmu + opłaty administracyjne + komórka + parking (dwa ostatnie, gdy są w ofercie). Nowe kolumny `storage_fee`, `parking_fee`; suma w `totalPrice()`.
3. **D-04** Leaflet z CDN jsDelivr (1.9.4, przypięty, leniwie), bez kopii w repo.
4. **D-08** Redirect URLs, sekrety i Pages zrobione. Screenshot Doorway w `docs/reference/doorway.webp`.
5. D-03, D-05, D-06, D-07 przyjęte zgodnie z rekomendacją (bez sprzeciwu).

## Fala B zrobiona (6.12.2026)

PR-y #1 (krok 0), #2 (krok 1) i #3 (krok 2) scalone do `main` jako merge commity.

- **Krok 1** (`step-1-db`): `supabase/flat_schema.sql`, `flat_tests.sql`, `flat_seed.sql`, `docs/SETUP-DB.md`. Decyzje podjęte w kroku i wskazówki dla kroków 2–6 w `docs/PROGRESS-1.md`. **SQL nie był jeszcze uruchomiony.**
- **Krok 2** (`step-2-skeleton`, nazwa inna niż w planie): szkielet PWA, `js/data/listings.js`, 6 mieszkań demo, `tests/listings.html`. API warstwy danych i zasady dla kroków 3–5 w `docs/PROGRESS-2.md`. **Nic nie było sprawdzone w przeglądarce** (testy, 375 px w `?demo`, logowanie).
- Poprawka koordynatora przy przeglądzie: demo używało `source: "manual"`, baza dopuszcza `otodom` / `olx` / `other`; zmienione na `other`.

## Otwarte

1. GitHub Pages: pierwszy deploy padł, bo Pages nie było jeszcze włączone; po włączeniu (źródło GitHub Actions) ponowiony deploy przeszedł 6.12.2026. Apka odpowiada na https://dianalumen.github.io/FlatHunt/, logowanie niesprawdzone.
2. Baza założona 6.12.2026 (SETUP-DB kroki 1–3). Pierwsze uruchomienie wyłapało trzy błędy kroku 1, poprawione w gałęzi `fix-1-floor-check`: kolizja nazwy `flat_listings_floor_check` z automatyczną nazwą checka kolumny `floor` (42710), `%` we wzorcach `ilike` wewnątrz `format()` w `flat_tests.sql` (22023) i zabezpieczenie `v_email` w seedzie łapiące się na „zamień wszystkie”. Seed: Happa to Mame i Centrum bez współrzędnych, 4 stałe pytania. Wyniki: `flat_tests.sql` **133 passed, 0 failed** (dokumenty podawały 134 przez błąd liczenia, wyjaśnione w 1T i poprawione), testy Kuchni **219 passed, 0 failed**.
3. Drobiazg dla kroku 6: `listPlaces()` sortuje po `created_at`, a `flat_places` ma kolumnę `position`.
4. **Nic z fali C nie było jeszcze oglądane w przeglądarce.** Panel przeglądarki w aplikacji odrzuca nawigację (localhost i github.io), Claude in Chrome niepołączony, Node brak. Składnia sprawdzona w JavaScriptCore, `tests/list.html` 60/60. Pierwsze sprawdzenie: Ty na telefonie po deployu albo testy fali D (wymagają działającej przeglądarki).
5. Licznik „OK / ?” na karcie listy: styk kroków 3 i 4, do dopięcia (krok 6 albo 8).
6. Z raportu 1T (`docs/TEST-1T.md`): 🟡 R-1 `raw` w każdym `select("*")` i evencie realtime (krok 8 / v2), 🟡 R-2 subskrypcja bez filtra `household_id` (krok 8).

## Fala C zrobiona (6.12.2026)

- 1T: PASS z uwagami, PR #5.
- Kroki 3, 4, 5 w jednym PR #6 z gałęzi `wave-c-check` (trzy merge commity gałęzi kroków + rozwiązanie konfliktów w końcówkach `i18n/pl.js` i `styles.css`, `CACHE = flathunt-v2`). Notatki: `docs/PROGRESS-3.md`, `-4.md`, `-5.md`.
- Import: 16 ofert z OLX i Otodom wpisanych do bazy przez SQL Editor (status `saved`, udogodnienia w `raw`). Plik importu poza repo, w worktree `.claude/worktrees/import`.

## Następny krok

Fala D: krok 6 (Sonnet 5.5 · high, tryb oglądania i ustawienia), obok testy 3–4T (Opus 5.5 · medium) i 5T (Sonnet 5.5 · medium). Testy wymagają działającej przeglądarki — przed ich startem połączyć Claude in Chrome albo odblokować panel przeglądarki.
