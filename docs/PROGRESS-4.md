# FlatHunt — postęp: krok 4 (szczegóły i kryteria)

Gałąź `step-4-criteria` (od `main` `dfa7453`), worktree `.claude/worktrees/step-4-criteria`. Nie wypchnięta. Pliki kroku: `js/criteria.js`, `js/data/questions.js`, `js/views/detail.js`, `tests/criteria.html`. We wspólnych plikach tylko dopiski w sekcji `step 4` (`i18n/pl.js`, `styles.css`, `js/views/routes.js`). `sw.js` i `list.js` nietknięte.

## Nie sprawdzone (ważne)

**Nic z tego kroku nie zostało uruchomione.** Na tym Macu nie ma Node'a, a start lokalnego serwera dla przeglądarki w aplikacji (`python3 -m http.server`) został w tej sesji odrzucony przez klasyfikator uprawnień, więc nie otworzyłem ani `tests/criteria.html`, ani `?demo#detail/demo-1`. Logikę `criteria.js` i oczekiwane wyniki testów przeszedłem ręcznie, linia po linii, i jedną pomyłkę w oczekiwaniach (licznik demo-1) poprawiłem tą drogą. To nie zastępuje uruchomienia.

Do zrobienia przez kogokolwiek z działającym serwerem:
1. `python3 -m http.server 8000`, potem `http://localhost:8000/tests/criteria.html` (ma pokazać `PASS: N checks`).
2. `http://localhost:8000/?demo#detail/demo-1` przy 375 px: zdjęcie-kafelek, licznik, „Do zapytania”, sekcje, OK/Nie/? (zapis w pamięci demo), notatka, pole metrów szaf.
3. Z `config.js` na żywej bazie: otwarcie oferty zapisuje `criteria` (wpisy `auto`) i wiersze `flat_questions` (`origin = auto`); ponowne otwarcie nie dubluje.

## Co jest

### `js/criteria.js`

18 kryteriów: 17 ze SPEC plus `winda` (waga plus, sekcja Budynek), bo jest w danych demo i w imporcie, a SPEC mówi, że to jedna linijka. Klucze: `prowizja`, `wypowiedzenie`, `dostepne_od`, `metraz`, `pokoje`, `pietro`, `gospodarcze`, `wc2`, `garderoba`, `szafy`, `klima`, `okna_ns`, `balkon`, `ogrzewanie_miejskie`, `dzwiekoszczelnosc`, `hala`, `komorka`, `winda`. Każde ma sekcję, typ (`tri` albo `meters` dla szaf), wagę (`must`/`plus`) i opcjonalnie `threshold` + `auto`. Nazwa i pytanie: `crit_<klucz>` i `crit_<klucz>_q` w `i18n/pl.js`.

Progi (jedno miejsce: `threshold` w tablicy):

| Kryterium | Z pola | OK, gdy |
|---|---|---|
| Metraż | `areaM2` | > 65 |
| Pokoje | `rooms` | 3–4 |
| Piętro | `floor` | 1–3; parter tylko, gdy „Klimatyzacja / rolety” = OK (nie = nie, brak = pytanie); suterena i > 3 = nie |
| Dostępne od | `availableFrom` | ≤ 2027-01-31 |
| Prowizja | `commission` | 0 (brak pola = pytanie) |
| Hala garażowa | `parkingFee` | opłata > 0 w ofercie = OK (D-02) |
| Komórka / piwnica | `storageFee` | opłata > 0 w ofercie = OK (D-02) |

Format wpisu w `criteria` to ten ze SPEC, `{v, value?, note?}`, plus dwa dodatkowe znaczniki:
- `auto: true` wpis policzony z liczb oferty, przeliczany przy każdej zmianie liczb. **Wybór człowieka (wpis bez `auto`) nigdy nie jest nadpisywany.** Ręczne `?` ani sama notatka niczego nie rozstrzygają, więc werdykt automatyczny przez nie prześwituje.
- `src: "import"` wpis zastosowany z propozycji z `raw.amenities`.

Funkcje:
- `effectiveCriteria(listing)` werdykt do pokazania (ręczny > automatyczny). Brak klucza = brak informacji.
- `criteriaSummary(listing)` → `{ total, ok, no, unknown, mustNo }`; `counterText(summary)` → „11/18 OK · 2 ?” (bez części `· n ?`, gdy nic nie brakuje). Liczy z danych oferty, więc działa na każdej ofercie, także takiej, której nikt jeszcze nie otworzył.
- `missing(listing)` kryteria bez odpowiedzi lub ze `?`; to one stają się pytaniami `auto`.
- `autoPatch(listing)` → `{ criteria }` do zapisania albo `null`, gdy nic się nie zmienia (idempotentne). Zachowuje wpisy ręczne, nieznane klucze i notatki.
- `evalAuto`, `setCriterion` (null = cofnij wybór), `setNote`, `setValue` (metry szaf), wszystkie czyste (nie zmieniają wejścia).
- `suggestFromRaw(listing)`, `applySuggestions(criteria, suggestions, keys?)`, opis niżej.

### Licznik na karcie listy (dla kroku 3)

`list.js` jest plikiem kroku 3, więc tu go nie ruszałem. Wystarczy:

```js
import { criteriaSummary, counterText } from "../criteria.js";
counterText(criteriaSummary(listing)); // "9/18 OK · 9 ?"
```

`criteriaSummary` zwraca też `mustNo` (ile „musi” ma `nie`), gdyby karta miała to oznaczać. Opcjonalnie `add.js` może przed zapisem nowej oferty dołożyć `autoPatch({ ...nowa, criteria: {} })` do patcha, ale nie trzeba: szczegóły zapisują wyniki przy pierwszym otwarciu, a licznik i tak liczy się na bieżąco.

### `js/data/questions.js`

Ta sama zasada co `listings.js`: jeden interfejs dla Supabase i `?demo` (`state.backend.mem.questions`, które krok 2 już przygotował). `listQuestions(listingId)`, `saveQuestion(patch)`, `deleteQuestion(id)`, `subscribeQuestions(cb)`, `fromRow`/`toRow`.

`syncAutoQuestions(listingId, wanted, resolvedKeys)`: czyta istniejące pytania `auto` tej oferty, dopisuje te, których `criterion_key` jeszcze nie ma (częściowy indeks unikalny wyklucza `on_conflict`, jak ostrzegał PROGRESS-1), a otwarte pytania kryteriów, które dostały odpowiedź, oznacza `done = true`. Kod `23505` z wyścigu dwóch telefonów jest ignorowany. Odwrotnie nie działa: kryterium, które znów dostanie `?`, nie otwiera na nowo odhaczonego pytania (żeby nie kasować tego, co krok 6 odhaczy po zapytaniu). Do przemyślenia w kroku 6.

### `js/views/detail.js` (`#detail/<id>`, `tab: false`)

Zdjęcie (albo kafelek zastępczy przy braku lub błędzie), przyciski w kółkach (wstecz do ostatniej zakładki, link do ogłoszenia tylko `http(s)`), tytuł i adres, cena łącznie z `totalPrice()` i chip statusu (tylko do odczytu, zmiana statusu to krok 3), 4 kafelki (m², pokoje, piętro, dostępne od), licznik, „Do zapytania”, propozycje z ogłoszenia, kryteria w czterech sekcjach z przyciskami OK / Nie / ?, koszty (kaucja i prowizja osobno, D-02), notatki, przyklejony „Zadzwoń” (numer czyszczony do `[0-9+]`).

- Dotknięcie wciśniętego przycisku własnego wyboru cofa go (wraca automat albo „brak informacji”).
- Notatka i metry szaf zapisują się po wyjściu z pola, bez przerysowania (dotknięcie przycisku zaraz po wpisaniu nie przepada).
- Przy otwarciu: `autoPatch` → zapis, potem `syncAutoQuestions` (tylko gdy zestaw braków się zmienił od ostatniego razu na ekranie).
- Realtime: zmiana z drugiego telefonu odświeża ekran, chyba że ktoś pisze w polu.
- Brak przycisku „Tryb oglądania”: to krok 6 (dopisać obok „Zadzwoń”).
- Wejście z karty: `go("detail", id)` albo `#detail/<id>`.

## Udogodnienia z importu (`raw.amenities`) → kryteria

W bazie mogą być oferty z importu z `raw = { import: "pages-2026-12", amenities: [...], text }` (w rzeczywistości także m.in. `elevator`, `furnished`). `suggestFromRaw(listing)` proponuje tylko `ok`, i tylko dla kryteriów, które nie mają jeszcze odpowiedzi (puste albo `?`):

| Kryterium | Rozpoznaje (po normalizacji, bez polskich znaków) |
|---|---|
| `winda` | „winda” (nie „bez windy”), `raw.elevator === true` |
| `balkon` | balkon, taras, loggia |
| `gospodarcze` | „pom. użytkowe”, „pom. gospodarcze” |
| `garderoba` | garderoba |
| `wc2` | „2 WC”, „drugie WC”, „dwie łazienki” |
| `klima` | klimatyzacja, rolety |
| `hala` | „garaż/miejsce parkingowe” (w cenie, dopłata, w hali), **bez** „przed budynkiem” |
| `komorka` | piwnica, komórka lokatorska, **bez** „możliwość…” |

**Nic nie jest zapisywane samo.** Powody: (1) brak udogodnienia w ogłoszeniu to brak informacji, nie „nie”, więc nigdy nie proponuję `no`; (2) „garaż/miejsce parkingowe” to nie to samo co hala garażowa (miejsce na zewnątrz, w hali, z dopłatą), więc ręczne potwierdzenie jest tu uczciwsze; (3) zapis cudzych danych bez wiedzy użytkowniczki trudno cofnąć. Ekran szczegółów pokazuje ramkę „Z ogłoszenia” z listą nazw i przyciskiem „Zastosuj (n)”; zastosowane wpisy dostają `src: "import"` i są od tej pory wyborem człowieka. Nie jest rozpoznawane `raw.text`, tylko lista udogodnień.

Jeśli kiedyś ma być automat (np. krok 9, `parse-listing`), wystarczy zawołać `applySuggestions(criteria, suggestFromRaw(l))` i zapisać; reguły są w jednej tablicy `AMENITY_RULES`.

## Rozważone: D-02

Komórka i parking w ofercie (opłata `storageFee` / `parkingFee` > 0) ustawiają `komorka` i `hala` na OK jako wpisy `auto`. Można to nadpisać ręcznym `nie`. Kryterium „Hala garażowa” bierze więc „miejsce parkingowe” z ceny, bez rozróżniania hali i miejsca na zewnątrz; jeśli to ma znaczenie, trzeba rozdzielić pole (decyzja, nie zmiana kodu).

## Odchylenia i uwagi

- 18 kryteriów zamiast 17 (dodana `winda`), więc przykład „11/14” ze SPEC to u nas „n/18”.
- Wszystkie kryteria liczą się do licznika jednakowo, `plus` też; waga jest tylko widoczna w UI i w `mustNo`.
- Nazwy kluczy z demo (`winda`, `balkon`, `hala`, `komorka`, `wypowiedzenie`, `klima`, `dzwiekoszczelnosc`) są zachowane; jedyne, co stworzyłem od zera, to `ogrzewanie_miejskie` (z D-10 / SPEC), `okna_ns`, `gospodarcze`, `wc2`, `szafy`.
- Trasa dopisana jako `routes.views.detail = detail` pod objektem `routes`, żeby inne kroki nie edytowały tej samej linii obiektu.
- Teksty pytań `auto` zapisują się w bazie po polsku w chwili tworzenia; późniejsza zmiana `crit_<klucz>_q` nie zmienia istniejących pytań.
- Bez zmian w `sw.js` (`CACHE` bez podbicia) i `index.html`.

## Co dalej

1. Uruchomić testy i ekran (sekcja „Nie sprawdzone”), poprawić, co wyjdzie.
2. Krok 3: licznik na karcie z `criteriaSummary` + `counterText`; karta linkuje do `#detail/<id>`.
3. Krok 6: „Tryb oglądania” (przycisk w `detail.js`), lista „Do zapytania” z `listQuestions`, odpowiedzi w `flat_questions.answer`.
