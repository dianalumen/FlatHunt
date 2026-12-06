# FlatHunt — postęp: krok 3 (Lista, Dodaj, statusy, Prezentacje)

Gałąź `step-3-list` (z `origin/main`, `dfa7453`), worktree `.claude/worktrees/step-3-list`. Nie wypchnięta.

## Zrobione (6.12.2026)

- `js/views/list.js`: pole szukania (tytuł, adres, kontakt), chipy filtrów z licznikami (domyślnie „Wszystkie” bez Odrzuconych i Nieaktualnych, wybór zapamiętany w `hunt.list_filter`), karty ze zdjęciem (kafelek zastępczy, gdy brak linku albo się nie wczyta), ceną łącznie (`totalPrice`, D-02), ulicą, parametrami i godziną prezentacji. Na karcie dwa chipy: status (otwiera arkusz ze wszystkimi statusami) i „→ następny krok” (jedno kliknięcie, D-03).
- `js/shared/status-flow.js`: arkusz od dołu, kolejność i kolory statusów, `changeStatus()`. Przy „Umówione” formularz: data, godzina (czas Europe/Warsaw, D-06), imię i telefon kontaktu; zapis `viewing_at` + kontakt razem ze statusem.
- `js/views/viewings.js`: grupy Dziś / Jutro / Później, wiersz z godziną, ulicą, miniaturą, ceną i kontaktem; „Zadzwoń” (`tel:` oczyszczony), „Trasa” (Google Maps, współrzędne albo adres), „Oglądanie” (`#viewing/<id>`, ekran z kroku 6), „Status”. Plakietka na ikonie już działa z kroku 2 (`app.js`, ta sama funkcja `upcomingViewings`).
- `js/views/add.js`: pole na link, formularz, normalizacja linku (bez `#`, `utm_*`, `fbclid`, ukośnika na końcu), `source` z domeny, walidacja zgodna z `check` w schemacie (zakresy, piętro ≤ liczba pięter, tylko `http(s)`), wykrywanie duplikatu przed zapisem i po kodzie 23505.
- `js/shared/listing-fmt.js` (cena `4 750 zł`, ulica, linki) i `js/shared/when.js` (dzień i godzina w Warsaw, `warsawToIso`, grupowanie).
- **Realtime:** każdy ekran po evencie pobiera listę od nowa (debounce 150 ms), nic nie scala z `payload.new`. Zmiana rodzica `js/data/listings.js`: `listListings()` wybiera jawną listę kolumn **bez `raw`** (R-1 z `docs/TEST-1T.md`); `getListing()` dalej czyta cały wiersz.
- Teksty: koniec `i18n/pl.js` pod `// step 3`. Style: `styles.css` pod `/* step 3 */`. `routes.js` i `sw.js` bez zmian.
- Testy: `tests/list.html` (około 70 sprawdzeń: cena, linki, `tel:`, normalizacja, strefa Warsaw w zimie, lecie i w dniu zmiany czasu, grupowanie, filtr i szukanie, walidacja formularza).

## NIE sprawdzone

**W tej sesji nie uruchomiłem niczego w przeglądarce.** Automatyczny klasyfikator odrzucił start serwera (Bash `python3 -m http.server` i `preview_start`), a na Macu nie ma `node`. Kod był tylko przeczytany; wyniki testów policzyłem w głowie dla funkcji czasu i formularza. Do zrobienia przed merge:

1. Otworzyć `tests/list.html` (serwer: `python3 -m http.server 8000`), oczekiwane „PASS”.
2. `?demo` przy 375 px: lista, filtr, szukanie, zmiana statusu, „Umówione” → arkusz → Prezentacje, plakietka, Dodaj.
3. Realtime na żywej bazie (dwie karty, dwa konta).

## Uwagi dla kroków 4 i 6

- Licznik „11/14 OK · 2 ?” na karcie (SPEC) wymaga `js/criteria.js` z kroku 4: dopisać w `card()` w `list.js` po scaleniu.
- Karta linkuje do `#detail/<id>`, wiersz prezentacji do `#viewing/<id>`; do czasu kroków 4 i 6 router wraca na ostatnią zakładkę.
- Prezentacje z przeszłych dni (status wciąż „Umówione”) nie są pokazywane, tak jak w `upcomingViewings()`; zmienić status można z listy.
- Konflikty przy scalaniu będą na końcu `i18n/pl.js` i w `styles.css` (każdy krok dopisuje w tych samych miejscach); rozstrzygnąć zachowując obie strony.
