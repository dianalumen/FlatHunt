# FlatHunt — plan pracy w sesjach

Źródło: `docs/SPEC.md` (kopia dokumentu https://claude.ai/artifact/Qae2EUbAXDAJDATwMQ955Z, 6.12.2026).
Wzorzec procesu: HomeCafe (`~/Documents/code/homecafe/docs/PLAN.md`). Wzorzec kodu: Kuchnia i HomeCafe (obie tylko do odczytu).

Praca to 15 sesji w 6 falach. Sesje z tej samej fali nie zależą od siebie i mogą iść jednocześnie, każda we własnym worktree i gałęzi. Wersja 1 to fale A–E, wersja 2 to fala F.

## Zasady dla każdej sesji

1. Start od plików, nie od historii czatu: `CLAUDE.md`, `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/CONVENTIONS.md` (+ `docs/DISCREPANCIES.md`).
2. Budżet kontekstu 30%. Gdy sesja się do niego zbliża, kończy pod-krok, dopisuje notatkę do `docs/PROGRESS-<krok>.md` (co zrobione, co dalej, otwarte pytania), commituje i staje.
3. Kuchnia i HomeCafe tylko do odczytu, tabel Kuchni nie zmieniamy.
4. Każdy krok to gałąź `step-<n>-<nazwa>` i PR do `main`. Merge to deploy. Każdy PR aktualizuje `?demo`.
5. Testuje inny model niż ten, który budował. Sesja testowa tylko raportuje, poprawki robi sesja budująca albo krok 8.
6. Sesje równoległe piszą we własnych plikach. Wspólne pliki (`i18n/pl.js`, `styles.css`, `sw.js`, `index.html`) tylko dopisują na końcu własnej sekcji, pod komentarzem z numerem kroku. `CACHE` w `sw.js` podbija się raz, przy scalaniu.
7. Każdy prompt zaczyna się od „Najpierw pokaż plan zmian, potem koduj”.
8. Krok z ⏸ wymaga akcji albo decyzji użytkowniczki.

## Plan sesji

| Fala | Krok | Sesja | Model · effort | Po kroku | Gotowe, gdy |
| --- | --- | --- | --- | --- | --- |
| A | 0 | Start i dokumenty ✅ | Sonnet 5.5 · medium | – | Repo, `CLAUDE.md`, `docs/` (SPEC, PLAN, CONVENTIONS, DISCREPANCIES, PROGRESS). Zrobione 6.12.2026 |
| B | 1 | Baza i RLS ✅ | Opus 5.5 · high | 0 | `flat_schema.sql`, `flat_tests.sql`, `flat_seed.sql`, `docs/SETUP-DB.md`. ⏸ uruchamiasz w SQL Editorze |
| B | 2 | Szkielet PWA ✅ | Sonnet 5.5 · medium | 0 | Logowanie, czarna pigułka z 5 pustymi ekranami, tokeny, `js/data/listings.js` z danymi `?demo`, manifest, ikony, SW, deploy na Pages |
| C | 1T | Test bazy ✅ | Sonnet 5.5 · high | 1 | Raport PASS/FAIL i diff schematu Kuchni przed/po |
| C | 3 | Lista, Dodaj, statusy, Prezentacje ✅ | Sonnet 5.5 · high | 2 | Ręczne dodanie oferty, zmiana statusu jednym kliknięciem, Umówione trafia do Prezentacji |
| C | 4 | Szczegóły i kryteria ✅ | Sonnet 5.5 · high | 2 | `js/criteria.js`, automatyczne progi, licznik „11/14 OK · 2 ?”, braki jako pytania `auto` |
| C | 5 | Mapa i odległości w linii prostej ✅ | Opus 5.5 · high | 2 | Pinezki z ceną, karta od dołu, Nominatim i ręczna pinezka, haversine, linki Google Maps |
| D | 6 | Tryb oglądania, ustawienia, offline | Sonnet 5.5 · high | 4 | OK/nie/? na pełnym ekranie, „Do zapytania”, stałe pytania, zapis offline, „Zakończ oglądanie” |
| D | 3–4T | Test listy i kryteriów | Opus 5.5 · medium | 3, 4 | Scenariusz na dwóch kontach, realtime, 375 px, raport |
| D | 5T | Test mapy | Sonnet 5.5 · medium | 5 | Pinezki, geokodowanie, linki, wydajność przy 30 ofertach, raport |
| E | 7 | Test akceptacyjny | Opus 5.5 · high | 6, 3–4T, 5T | Lista MVP odhaczona, instalacja PWA, offline. ⏸ telefony |
| E | 8 | Poprawki | Sonnet 5.5 · medium | 7 | Zielony test akceptacyjny |
| F | 9 | `parse-listing` (wersja 2) | Opus 5.5 · high | 8 | Edge Function dla Otodom, OLX i og:, mapowanie na kryteria, `share_target`. ⏸ 2–3 prawdziwe linki, wdrożenie funkcji |
| F | 10 | `distances` (wersja 2) | Opus 5.5 · high | 8 | Overpass + OpenRouteService, zapis w `flat_distances`, przycisk „przelicz”. ⏸ klucz ORS w sekretach Supabase |
| F | 9–10T | Test Edge Functions | Sonnet 5.5 · high | 9, 10 | Raport: brak kluczy we froncie, zachowanie przy 403 i limitach, CORS |

### Dobór modeli

Opus 5.5 · high tam, gdzie błąd jest drogi albo trudny do zauważenia: RLS, mapa (Leaflet, geokodowanie, karta od dołu, wiele ruchomych części) i Edge Functions (parsowanie obcych stron, klucze, limity API). Sonnet 5.5 robi szkielet i ekrany CRUD według ustalonych wzorców, szybciej i taniej. Test zawsze robi model, który danego kroku nie pisał.

### Równoległość

- **Fala B:** kroki 1 i 2 jednocześnie. Krok 1 pisze tylko w `supabase/` i `docs/SETUP-DB.md`, a front działa na `?demo`.
- **Fala C:** 1T, 3, 4 i 5 jednocześnie, po scaleniu kroku 2. Warunek: krok 2 zostawia gotową warstwę danych i dane demo, a każdy ekran to osobny plik w `js/views/`.
- **Fala D:** krok 6 po scaleniu 4. Testy 3–4T i 5T obok kroku 6, każdy w swojej sesji.
- **Fala F:** kroki 9 i 10 jednocześnie, każdy w swoim katalogu `supabase/functions/`.

## Prompty startowe

Każdy prompt od kroku 1 poprzedza ten sam wstęp:

```text
Najpierw pokaż plan zmian, potem koduj. Przeczytaj CLAUDE.md, docs/PLAN.md, docs/PROGRESS.md, docs/CONVENTIONS.md i docs/DISCREPANCIES.md. Kuchnia (~/Documents/code/kitchen) i HomeCafe (~/Documents/code/homecafe) tylko do odczytu.
```

**Krok 1: Baza i RLS · Opus 5.5 · high**

```text
Krok 1: baza. Napisz idempotentny supabase/flat_schema.sql: 4 tabele flat_* (z storage_fee i parking_fee wg D-02), RLS przez current_household(), revoke + grant dla authenticated, trigger updated_at, realtime dla flat_listings i flat_questions, złożone FK w obrębie domu, enumy jako check. Dodaj supabase/flat_tests.sql w stylu cafe_tests.sql z HomeCafe (dwóch członków, inny dom, anon, użytkownik bez domu), supabase/flat_seed.sql (Happa to Mame, Centrum, stałe pytania) i docs/SETUP-DB.md. Nie dotykaj tabel Kuchni.
```

**Krok 2: Szkielet PWA · Sonnet 5.5 · medium**

```text
Krok 2: szkielet PWA. Przejmij mechanikę z HomeCafe: index.html, app.js, bramki (tylko logowanie i reset hasła), sw.js, manifest, ikony z tools/make_icons.py, pages.yml, i18n/pl.js, tryb ?demo. Dolna czarna pigułka z pustymi ekranami Lista, Mapa, Dodaj, Prezentacje, Ustawienia. Tokeny z sekcji Design w docs/SPEC.md, wygląd ze screenshota docs/reference/doorway.webp (obejrzyj go). Przygotuj js/data/listings.js (to samo API dla Supabase i ?demo, z totalPrice() wg D-02) i dane demo z 6 mieszkaniami, żeby kroki 3, 4 i 5 mogły iść równolegle i dopisywać tylko własne pliki w js/views/.
```

**Krok 1T: Test bazy · Sonnet 5.5 · high**

```text
Krok 1T: test bazy, tylko raport, bez poprawek kodu. Przejrzyj flat_schema.sql i flat_tests.sql: dostęp z innego domu, anon, użytkownik bez domu, wskazanie cudzego listing_id przez FK, payloady realtime. Porównaj schemat Kuchni przed i po. Wynik zapisz w docs/TEST-1T.md.
```

**Krok 3: Lista, Dodaj, statusy, Prezentacje · Sonnet 5.5 · high**

```text
Krok 3: pliki js/views/list.js, add.js i viewings.js. Karty ze zdjęciem, ceną łącznie i ulicą, chipy statusów do filtrowania, zmiana statusu jednym kliknięciem; przy Umówione pytanie o datę, godzinę i kontakt. Prezentacje pogrupowane na dziś, jutro i później, z Zadzwoń i trasą w Google Maps, plakietka z liczbą na ikonie. Realtime. Testy w tests/list.html, sprawdzenie przy 375 px w ?demo.
```

**Krok 4: Szczegóły i kryteria · Sonnet 5.5 · high**

```text
Krok 4: js/criteria.js (klucz, nazwa, sekcja, typ, waga, próg) i js/views/detail.js. Progi liczbowe (m², pokoje, piętro, data) oceniane automatycznie, zapis w kolumnie criteria, licznik OK i ? na karcie, braki zapisywane jako pytania auto w flat_questions. Testy logiki w tests/criteria.html.
```

**Krok 5: Mapa · Opus 5.5 · high**

```text
Krok 5: js/views/map.js i js/shared/geo.js. Leaflet 1.9.4 z CDN jsDelivr z integrity, ładowany leniwie (D-04), kafelki CARTO Positron z podpisem, pinezki-pigułki z ceną, kolor według statusu, karta od dołu. Geokodowanie Nominatim maks. 1 zapytanie/s i ręczne stawianie pinezki. Haversine do flat_places, linki Google Maps: trasa w 4 trybach oraz Lidl, galeria i przystanek w okolicy. Testy w tests/geo.html.
```

**Krok 6: Tryb oglądania i ustawienia · Sonnet 5.5 · high**

```text
Krok 6: js/views/viewing.js i settings.js. Pełny ekran z dużymi OK / nie / ?, lista Do zapytania z braków, stałe pytania i własne notatki, zapis offline z kolejką jak store.js w Kuchni, Zakończ oglądanie zmienia status na Obejrzane. Ustawienia: stałe miejsca, stałe pytania, wylogowanie.
```

**Kroki 3–4T (Opus 5.5 · medium) i 5T (Sonnet 5.5 · medium): testy funkcjonalne**

```text
Krok 3–4T (lub 5T dla mapy): test funkcjonalny, tylko raport. Dwie karty, dwa konta, scenariusz dodaj → umów → szczegóły → mapa. Sprawdź realtime, 375 px, polskie znaki, odpowiedzi API w DevTools. Raport PASS/FAIL do docs/TEST-<krok>.md.
```

**Krok 7: Test akceptacyjny · Opus 5.5 · high**

```text
Krok 7: test akceptacyjny. Przejdź całą listę MVP z sekcji Cel i zakres w docs/SPEC.md, instalację PWA i offline trybu oglądania. Przygotuj mi checklistę do przejścia na telefonie i zbierz błędy w docs/PROGRESS.md.
```

**Krok 8: Poprawki · Sonnet 5.5 · medium**

```text
Krok 8: popraw błędy z raportów 1T, 3–4T, 5T i 7, każdy z testem, który go łapie.
```

**Krok 9: parse-listing · Opus 5.5 · high**

```text
Krok 9 (wersja 2): Edge Function supabase/functions/parse-listing. Otodom z __NEXT_DATA__, OLX z JSON-LD i __PRERENDERED_STATE__, inne z og:. Zwraca pola formularza, null dla braków i mapowanie udogodnień na kryteria, surowe dane do kolumny raw. Pole Wklej link w ekranie Dodaj, share_target w manifeście. Przypadki testowe z linków, które podam. Wdrożenie funkcji opisz krok po kroku, zrobię je ręcznie.
```

**Krok 10: distances · Opus 5.5 · high**

```text
Krok 10 (wersja 2): Edge Function supabase/functions/distances. Overpass: 3 najbliższe Lidle, galerie i przystanki w linii prostej; OpenRouteService pieszo, rowerem i autem; zapis do flat_distances, przycisk przelicz. Klucz ORS tylko w sekretach Supabase.
```

**Krok 9–10T: Test Edge Functions · Sonnet 5.5 · high**

```text
Krok 9–10T: test Edge Functions, tylko raport: brak kluczy we froncie i w repo, zachowanie przy 403 i limitach API, puste pola, CORS.
```
