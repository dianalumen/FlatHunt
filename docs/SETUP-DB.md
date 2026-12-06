# FlatHunt — uruchomienie bazy (krok 1)

Wszystko robisz ręcznie w **Supabase → SQL Editor**, w projekcie Kuchni (D-01), tak jak przy Kuchni i HomeCafe.
Każdy plik wklejasz **w całości** w nowe zapytanie (*New query*) i klikasz **Run**.
Żaden plik nie zmienia tabel Kuchni ani HomeCafe. Wszystkie obiekty FlatHunt mają prefiks `flat_`.

## Kolejność

| # | Co | Plik | Czego się spodziewać |
|---|---|---|---|
| 0 | (opcjonalnie) sprawdź, że oba konta są w tym samym domu Kuchni | zapytanie z sekcji „0” poniżej | dwa wiersze z **tym samym**, niepustym `household_id` |
| 1 | schemat | `supabase/flat_schema.sql` | „Success. No rows returned” |
| 2 | testy | `supabase/flat_tests.sql` | wiersz 0: `PASS`, `SUMMARY`, „134 passed, 0 failed” |
| 3 | stałe miejsca i pytania | `supabase/flat_seed.sql` (najpierw wpisz e-mail na górze pliku) | 6 wierszy: 2 × `place`, 4 × `question` |
| 4 | (opcjonalnie) testy Kuchni i HomeCafe | `supabase/tests.sql` z Kuchni, `supabase/cafe_tests.sql` z HomeCafe | jak dotąd: wiersz 0 `PASS` |

Po każdej zmianie schematu (np. poprawkach z testu 1T) uruchom ponownie krok 1 i krok 2. Kroki 1, 2 i 3 można powtarzać bez szkody: pliki są idempotentne, a testy wszystko po sobie cofają.

## 0. Czy oba konta są w jednym domu?

Wpisz swoje dwa adresy e-mail:

```sql
select u.email, m.household_id
from auth.users u
left join public.household_members m on m.user_id = u.id
where u.email in ('ty@example.com', 'partner@example.com');
```

Oba wiersze muszą mieć ten sam, niepusty `household_id` (D-01). Jeśli partner nie ma domu, niech najpierw dołączy do Twojego domu w Kuchni kodem zaproszenia. Konto bez domu loguje się do FlatHunt, ale widzi zero mieszkań.

## 1. Schemat

`flat_schema.sql` najpierw sprawdza, czy jest schemat Kuchni. Jeśli zobaczysz `Kitchen schema not found`, to znaczy, że jesteś w złym projekcie Supabase.

Komunikat `publication supabase_realtime not found; skipping realtime setup` (w zakładce z komunikatami) oznacza, że w projekcie nie ma realtime. Wtedy testy pokażą 1 `FAIL` przy realtime. W projekcie Kuchni ta publikacja istnieje, więc nie powinno się to zdarzyć.

## 2. Testy: co znaczy wynik

- Wiersz 0 (`SUMMARY`) mówi `PASS` i „134 passed, 0 failed”. To jest oczekiwany wynik.
- Jeśli jest `FAIL`, skopiuj wszystkie wiersze z `FAIL` (kolumna `detail` mówi, co wróciło) i wklej je do sesji.
- Wiersz „test run stopped early at step: …” oznacza, że test przerwał się w danym kroku. Też go skopiuj.
- Testy tworzą fałszywych użytkowników (`flat-test-…@example.test`), dwa domy i dane, a na końcu wszystko wycofują. W bazie nic nie zostaje.

Co jest sprawdzane:

| Grupa | Co |
|---|---|
| 0. statyczne | 4 tabele, RLS i jedna polityka „household members” na każdej, uprawnienia (nic dla anon, bez TRUNCATE / REFERENCES / TRIGGER), triggery `updated_at`, realtime tylko dla `flat_listings` i `flat_questions`, złożone FK, brak polityk i triggerów `flat` na tabelach Kuchni, kolumny kosztów z D-02, domyślne `criteria = {}` |
| 1–3. dwóch członków | A dodaje miejsce, ofertę ze wszystkimi polami, pytania i odległości. B (partner w tym samym domu) widzi wszystko, zmienia status, kryteria i odpowiedzi, usuwa |
| 4. ograniczenia | zły status, portal, ujemne kwoty (także komórka i parking), `criteria` niebędące obiektem albo większe niż 16 KB (D-10), linki inne niż `http(s)`, pół współrzędnych, piętro wyższe niż budynek, oferta bez linku, tytułu i adresu, duplikaty |
| 5. inny dom | O nic nie czyta, nie zmienia i nie usuwa w domu H. Nie podepnie pytania ani odległości pod cudzą ofertę lub miejsce (błąd `23503`) i nie przeniesie swojej oferty do H |
| 6. bez domu | L widzi zero wierszy i nic nie zapisze |
| 7. wylogowany | anon dostaje `42501` na każdej tabeli |
| 8. wyjście z domu | partner usunięty z domu traci dostęp |
| 9. kaskady | usunięcie miejsca, oferty i całego domu sprząta powiązane wiersze, inny dom zostaje nietknięty |

## 3. Stałe miejsca i pytania

Otwórz `flat_seed.sql` i na górze, w bloku `fill in`, wpisz:

- `v_email`: e-mail jednego z Was (wybiera dom; drugie konto widzi to samo).
- Współrzędne Happa to Mame i Centrum, jeśli je znasz: w Google Maps kliknij miejsce prawym przyciskiem, pierwsza pozycja menu to `szerokość, długość` (np. `52.4064, 16.9252`). Pierwsza liczba to `lat`, druga `lng`. Możesz je zostawić jako `null` i ustawić później w Ustawieniach apki.

Wynik to 6 wierszy: dwa miejsca (`place`) i cztery stałe pytania (`question`):

1. Czy słychać ulicę przy zamkniętych oknach?
2. Na co wychodzi balkon?
3. Jakie są zapisy o wypowiedzeniu?
4. Czy właściciel może zabrać część mebli?

Ponowne uruchomienie nie robi duplikatów. Gdy dopiszesz współrzędne i uruchomisz plik jeszcze raz, miejsca dostaną nowe współrzędne. Pytania zmienione w apce zostają, jak były.

Błędy: `Put your e-mail into v_email…` oznacza, że e-mail nie został wpisany. `No Kitchen household for …` oznacza, że to konto nie ma domu w Kuchni.

## Co jest w schemacie (skrót)

| Tabela | Co trzyma | Uwagi |
|---|---|---|
| `flat_listings` | mieszkanie | kolumny ze SPEC, w tym `storage_fee` i `parking_fee` (D-02). Cenę łącznie liczy `totalPrice()` w JS, nie baza. Do zapisu wystarczy link, tytuł albo adres. Ten sam link w jednym domu tylko raz (`23505`) |
| `flat_questions` | pytania do oglądania | `listing_id` puste oznacza stałe pytanie z Ustawień (`origin = 'fixed'`). `own` to własne pytanie do oferty. `auto` to brak z kryteriów, z `criterion_key`, jedno na ofertę i kryterium. Stałe pytanie można skopiować do oferty, żeby zapisać odpowiedź |
| `flat_places` | stałe miejsca | `lat`/`lng` mogą być puste, dopóki nie ustawisz ich w Ustawieniach (oba albo żadne). Nazwy bez duplikatów |
| `flat_distances` | odległości (wersja 2) | `poi_type`: `lidl`, `mall`, `stop` albo `place` (wtedy z `place_id`). `poi_kind`: `bus`/`tram`, tylko dla przystanku. Jeden wiersz na ofertę i cel |

- Każda tabela: `household_id` domyślnie `current_household()`, RLS z jedną polityką „household members” (każdy członek domu czyta i zmienia wszystko), uprawnienia tylko dla `authenticated`, `created_by` tylko do wyświetlania, `updated_at` z triggera.
- Odwołania między tabelami idą złożonym kluczem `(household_id, …)`, więc nie da się wskazać oferty ani miejsca z innego domu.
- Usunięcie oferty usuwa jej pytania i odległości, a usunięcie miejsca usuwa odległości do niego.
- Statusy: `saved`, `messaged`, `scheduled`, `viewed`, `rejected`, `offer_made`, `offer_closed`, `inactive`. Baza nie pilnuje kolejności (D-03).
- Portale (`source`): `otodom`, `olx`, `other`.
- `criteria`: obiekt JSON do 16 KB, klucze z `js/criteria.js` (D-10). `raw`: obiekt albo tablica do 512 KB (parser w wersji 2).
- Realtime: `flat_listings` i `flat_questions` (kanał `flat-<household_id>`). Zdarzenie DELETE niesie tylko `id`.

## Kody błędów z bazy (dla UI)

- `23505`: duplikat. Ten sam link oferty w domu, drugie pytanie `auto` dla tego samego kryterium, stałe pytanie albo miejsce o tej samej nazwie, druga odległość do tego samego celu.
- `23514`: wartość poza zakresem (np. ujemna kwota, zły status, `criteria` niebędące obiektem). UI powinien pilnować tego wcześniej, więc ten błąd oznacza błąd w kodzie.
- `23503`: odwołanie do oferty albo miejsca, którego nie ma w Twoim domu (np. usunięte na drugim telefonie).
- `42501`: brak dostępu (wylogowany albo zapis do cudzego domu).
