# FlatHunt — postęp: krok 6 (tryb oglądania, ustawienia, edycja oferty)

Gałąź `step-6-viewing` z `origin/main` (`52a02d5`) plus merge `origin/fix-flicker-map` (PR #8: pętla zapisu kryteriów, mrugające zdjęcia, kafelki mapy). Worktree `.claude/worktrees/step-6-viewing`. Nie wypchnięta.

## Zrobione (6.12.2026)

### Tryb oglądania: `js/views/viewing.js` (`#viewing/<id>`, bez paska kart)
- Góra: wstecz, adres i tytuł oferty, plakietka stanu zapisu („Offline · czeka 2 zapisy”, „Zapisuję… (1)”), licznik „n/18 OK · m ?”.
- **Do zapytania**: pytania `auto` z `flat_questions` (powstają z braków w kryteriach przez `syncFromCriteria`, wspólne ze szczegółami). Odhaczanie kółkiem, pole odpowiedzi pod pytaniem; wpisanie odpowiedzi samo odhacza. Kryterium, które dostało OK / Nie, odhacza swoje pytanie (`settledAutoQuestions`).
- **Kryteria** w rozwijanych sekcjach (`<details>`; sekcje bez braków startują zwinięte): wysokie przyciski OK / Nie / ?, ponowne dotknięcie wciśniętego cofa wybór, notatka i metry szaf jak w szczegółach. Logika w `js/criteria.js`, opis wartości z `critMeta` (wyeksportowane z `detail.js`).
- **Stałe pytania**: przy wejściu każda oferta dostaje własną kopię każdego stałego pytania z Ustawień (`origin = 'fixed'`, `listing_id` oferty; schemat to dopuszcza), więc odpowiedź należy do mieszkania. Kopie dopasowane po tekście (bez wielkości liter i spacji); gdy dwa telefony zrobią kopię równocześnie, ekran pokazuje jedną (z odpowiedzią).
- **Moje pytania** (dodawanie z id nadanym na telefonie, więc działa offline) i **Notatki z oglądania** (`flat_listings.notes`).
- **Zakończ oglądanie**: `finishStatus()` → `viewed` dla `saved / messaged / scheduled`; oferta już po oglądaniu (`viewed`, `offer_made`, `offer_closed`, `rejected`, `inactive`) zostaje, jak jest, żeby spóźnione dotknięcie nie cofnęło oferty. Po zapisie przejście do szczegółów.
- Wejście: przycisk „Tryb oglądania” przyklejony na dole szczegółów (obok „Zadzwoń”), „Oglądanie” w wierszu Prezentacji (z kroku 3, już prowadziło na `#viewing/<id>`).

### Zapis offline: `js/shared/outbox.js` + `js/data/sync.js`
- Kolejka jak w `store.js` Kuchni (zapis, który nie przeszedł z powodu sieci, czeka i idzie po powrocie; inny błąd odrzuca zapis i pokazuje komunikat), z trzema różnicami: **trzymana w `localStorage`** (`hunt.outbox`, przeżywa zamknięcie karty), **zapisy tej samej oferty / pytania łączą się** w kolejce (dziesięć dotknięć jednego kryterium to jeden zapis; nigdy do zapisu w locie), nowy zapis nie wyprzedza czekających.
- `js/shared/outbox.js` jest czyste (wstrzykiwane `send`, `storage`, `online`, timer), `js/data/sync.js` podpina je do `saveListing` / `saveQuestion`. `app.js` wywołuje `startSync()` po wejściu do apki (wysyła to, co zostało po poprzedniej sesji; nasłuch `online`; ponowna próba co 15 s).
- **Migawka**: ostatni stan oferty i pytań (bez `raw`) w `hunt.viewing.<id>`; gdy odczyt z bazy nie przejdzie, ekran otwiera się z migawki z paskiem „Brak sieci…”, a po powrocie sieci sam się odświeża. Wymaga, żeby oglądanie było choć raz otwarte z siecią.
- Realtime na tym ekranie: odświeża dopiero, gdy nic nie jest zapisywane ani wpisywane i gdy stan naprawdę się zmienił (porównanie podpisu bez znaczników czasu), żeby nie mrugało.
- Zadanie: `saveQuestion(patch, { insert: true })` wstawia wiersz z podanym `id` (pytanie zrobione offline).

### Ustawienia: `js/views/settings.js`
- **Stałe miejsca**: nazwa (zapis po wyjściu z pola), pole „adres albo współrzędne” + „Znajdź”: `parseCoords` rozpoznaje `52.4064, 16.9252` (także przecinek dziesiętny), inaczej adres idzie do Nominatim przez `geocode()` z `js/shared/geo.js` (tylko na przycisk, D-07). „Wyczyść współrzędne”, „Usuń” (z potwierdzeniem), dodawanie nowego miejsca. Dla Happa to Mame i Centrum, które mają `lat/lng` puste, domyślnie wpisana jest nazwa.
- **Stałe pytania**: edycja w miejscu, dodawanie, usuwanie. Duplikat (ten sam tekst bez wielkości liter) daje „Takie już jest.” (indeks `flat_questions_fixed_text_idx`). Zmiana albo usunięcie nie dotyczy kopii, które oferty już mają.
- **Konto**: e-mail i „Wyloguj” (`data-act="signout"`, obsługa w `app.js`).
- `listPlaces()` sortuje po `position`, potem po `created_at` (także w `?demo`; miejsca demo mają `position`). `js/data/places.js`: `addPlace`, `savePlace`, `deletePlace`.

### Edycja oferty
- Trasa **`#edit/<id>`** (`export const edit` w `add.js`, `tab: false`): ten sam formularz co Dodaj, wypełniony przez `formValues(listing)` (liczby z przecinkiem), zapis przez `saveListing({ id, ...patch })`. Osobna trasa, a nie `add/<id>`, bo `add` jest zakładką, a wejście w nią zmieniałoby zapamiętaną zakładkę, do której wraca „wstecz” w szczegółach.
- `buildPatch(vals, { edit: true })`: bez `status`, pole puste zapisuje się jako `null` (da się coś usunąć), reszta walidacji ta sama co przy dodawaniu; przy sprawdzaniu duplikatu linku pomijana jest edytowana oferta. Nie rusza `criteria`, `lat/lng`, `viewing_at` ani `raw`.
- W szczegółach: okrągły przycisk ołówka obok linku do ogłoszenia oraz pole **Notatki** na dole zawsze widoczne i edytowalne (zapis po wyjściu z pola, `saveListing({ id, notes })`).

### Licznik na karcie (styk kroków 3 i 4)
`list.js`: pod parametrami karty „n/18 OK · m ?” z `criteriaSummary` + `counterText` (3 linijki, klasa `.card-count`). Karty z listy nie mają `raw`, a licznik go nie potrzebuje.

### Pozostałe
- `sw.js`: `CACHE` v3 → **v4**; `js/data/sync.js` i `js/shared/outbox.js` w `SHELL` i w `modulepreload` (ładowane od startu). Ekrany z `js/views/` trafiają do cache przy pierwszym załadowaniu.
- Teksty: koniec `i18n/pl.js` pod `// step 6`. Style: koniec `styles.css` pod `/* step 6 */`.
- `?demo`: stałe pytania demo (3 sztuki) w `js/demo.js`, miejsca z `position`.

## Testy

`tests/viewing.html`: **82 sprawdzenia**, uruchomione w JavaScriptCore (`jsc -m`, z atrapami `window`, `document`, `navigator`, `localStorage`, `URL`, bo powłoka jsc ich nie ma): **PASS: 82 checks**. Zakres: rozpoznanie błędu sieci, kolejka (zapis online idzie od razu, offline czeka, scalanie, kolejność, zapis i odczyt z `localStorage`, ponowienie, błąd sieci w środku opróżniania, błąd inny niż sieć), `finishStatus` dla wszystkich ośmiu statusów, grupowanie i deduplikacja pytań, brakujące kopie stałych pytań, domykanie pytań `auto`, `parseCoords`, migawka, `newId`, mapowanie formularza edycji w obie strony (w tym `null` przy pustym polu, brak `status` i `criteria`), wreszcie ta sama kolejka podpięta do warstwy danych `?demo` (pytanie i notatka zrobione offline docierają po powrocie sieci; miejsca i stałe pytania).
Błąd znaleziony przy pisaniu testów i naprawiony: `flush()` przy braku sieci zostawiał w `flushing` zakończoną obietnicę, więc późniejsze próby nic nie robiły (ta sama pułapka jest we wzorcu z Kuchni, tam maskowana `await`em w pętli).

Inne testy w JavaScriptCore (ta sama atrapa): `tests/list.html` 58/60, `tests/criteria.html` 77/78, `tests/listings.html` 15/16, `tests/geo.html` nieuruchamiany.
- `list.html`: dwa niepowodzenia to artefakt atrapy `URL` (normalizacja linku używa prawdziwego `URL`), w przeglądarce przechodzą (krok 3 zgłosił 60/60).
- **Do poprawy w testach (nie moje, nie ruszałem):** `tests/criteria.html:129` oczekuje kluczy `toRow` w kolejności `criterion_key, answer`, a `FIELDS` w `questions.js` daje `answer, criterion_key`; `tests/listings.html:26` oczekuje `admin_fee, title`, a kod daje `title, admin_fee`. Porównanie idzie przez `JSON.stringify`, więc w przeglądarce te dwa też padną. Wystarczy zamienić kolejność kluczy w oczekiwanych wartościach.

## Nie sprawdzone

**Przeglądarka nie działała.** Panel przeglądarki w aplikacji odrzuca nawigację, `preview_start` uruchomił konfigurację z innego worktree (krok 5, port 8765), więc go zatrzymałem i niczego z niego nie oglądałem, a start własnego serwera przez Bash odrzucił klasyfikator uprawnień. Brak Node'a. Niesprawdzone więc:
1. Ekran `viewing` i `settings` w `?demo` przy 375 px (układ, `<details>`, przyklejony pasek, wysokość przycisków, pole odpowiedzi, klawiatura na iOS).
2. Edycja oferty (`#edit/<id>`), przycisk ołówka w szczegółach i pasek z dwoma przyciskami na dole szczegółów.
3. Licznik na karcie listy.
4. Tryb offline w prawdziwym DevTools (Network → Offline): zapis czeka, plakietka, wysłanie po powrocie, otwarcie ekranu z migawki, odświeżenie po powrocie sieci.
5. Zapisy na żywej bazie: wstawienie kopii stałego pytania z `listing_id` (`origin = 'fixed'`), wstawienie pytania z własnym `id`, `.is("listing_id", null)` w `listFixedQuestions`, `flat_places` (insert z `position`, update, delete) przez RLS, unikalność nazwy miejsca (`name_key`) i komunikat „Takie już jest.”.
6. Nominatim z ekranu Ustawień (CORS, Referer; to ta sama funkcja co na mapie).
Do sprawdzenia przez 5T / sesję koordynującą z działającą przeglądarką, albo ręcznie na telefonie po deployu. Ekrany były czytane, nie oglądane.

## Uwagi i znane ograniczenia

- **Pytania i `?`:** kryterium, które znów dostanie `?`, nie otwiera na nowo odhaczonego pytania `auto` (jak w kroku 4); tryb oglądania tego nie zmienia. Odpowiedź wpisana do pola odhacza pytanie, ale zdjęcie odhaczenia (puste pole) już nie.
- **Dwa telefony na raz:** dwie kopie tego samego stałego pytania są możliwe (brak unikalności w bazie dla kopii), ekran pokazuje jedną. Jednoczesna edycja tej samej oferty to „ostatni zapis wygrywa” na poziomie pól (zapis kryteriów jest całym obiektem `criteria`).
- **Edycja adresu nie zmienia współrzędnych:** po zmianie adresu pinezka zostaje stara, dopóki nie przesunie się jej na mapie (krok 5).
- **Własne pytanie nie ma usuwania** (tylko odhaczanie); stałe pytania i miejsca usuwa się w Ustawieniach.
- **Kolejność stałych pytań** w Ustawieniach: dodane na końcu, bez przesuwania w górę i w dół.
- Kolejka offline obejmuje tylko tryb oglądania (zapisy kryteriów, pytań, notatek, statusu końcowego). Reszta apki (lista, dodawanie, edycja, Ustawienia) wymaga sieci, jak dotąd.
- Pierwsze otwarcie trybu oglądania w danej sesji robi kilka zapytań po kolei (oferta, pytania, synchronizacja braków, stałe pytania, pytania ponownie). Jeśli to będzie wolne na słabym zasięgu, można sprowadzić do jednego odczytu.
- Nie dotykałem `docs/PROGRESS.md` ani `docs/PLAN.md` (konflikty przy scalaniu); do uzupełnienia przez sesję koordynującą.
