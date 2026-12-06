# FlatHunt — test kroku 1 (baza i RLS), raport 1T

Tester: Sonnet 5.5 (kod pisał Opus 5.5). 6.12.2026. Tylko raport, żadnych poprawek kodu.
Testowana wersja: gałąź `fix-1-floor-check` (`3240553`), czyli po trzech poprawkach. Gałęzi nie ma w `origin` i nie jest w `main`, więc to wersja lokalna.

## Wynik: PASS (z uwagami)

Nic w schemacie, testach ani seedzie nie narusza wymagań z kroku 1: izolacja domów, anon, konto bez domu, FK między domami i niedotykanie obiektów Kuchni trzymają. Brak znalezisk wagi 🔴. Są dwa 🟡 (oba dotyczą dopiero wersji 2 albo wydajności) i kilka 🟢.

**Czego ten test nie obejmuje.** Na Macu nie ma Postgresa, więc **niczego nie uruchomiłem**. To przegląd statyczny kodu SQL plus policzenie sprawdzeń skryptem. Wyniki z żywej bazy (`flat_tests.sql` 133/0, testy Kuchni 219/0) pochodzą od koordynatora i traktuję je jako dane wejściowe, nie jako własny pomiar. Payloadów realtime nie dało się sprawdzić w ogóle (patrz niżej).

## 1. Dlaczego 133, a nie 134

**Licznik w dokumentach jest zły. Żadne sprawdzenie nie wypadło po cichu.**

Policzone ze źródła (`supabase/flat_tests.sql`):

| Część | Liczba |
|---|---|
| wywołania `log := log \|\| ft_res(...)` w pliku | 84 |
| z tego w obsłudze błędu (l. 558, „test run stopped early”), wykonuje się tylko przy awarii | −1 |
| z tego wewnątrz pętli (9 wywołań w 6 pętlach) | −9 |
| pętle: tablica 23 INSERT-ów + tablica 8 + 12 (O: 4 tabele × 3) + 8 (L: 4 × 2) + 4 (anon) + 4 (authenticated bez id) | +59 |
| **razem przy czystym przebiegu** | **74 + 59 = 133** |

Niezależne ręczne zliczenie po grupach testu (od 0 do 9) dało również 133. „134” wzięło się z naiwnego policzenia 84 + 59 − 9 bez odjęcia wiersza z obsługi błędu; występuje w `docs/PROGRESS-1.md` (l. 10) i dwa razy w `docs/SETUP-DB.md` (l. 13 i 40). Bez zmiany w kodzie: poprawić liczbę na 133 w tych trzech miejscach (należy do kroku 8 albo do koordynatora).

Dlaczego to nie jest cicho pominięte sprawdzenie: każda awaria w trakcie przebiegu kończy się wierszem `FAIL … test run stopped early at step: …` (l. 558), a każda statyczna kontrola, która zwróciłaby błąd zapytania, daje tekst `error …`, który nie jest równy oczekiwanemu `NULL`, więc też jest `FAIL`. Wynik „133 passed, 0 failed” bez wiersza „stopped early” znaczy, że przeszły wszystkie 133 wykonane sprawdzenia i nie było przerwania.

## 2. Przegląd bezpieczeństwa (schemat i testy)

| Obszar | Ocena | Dlaczego |
|---|---|---|
| Dostęp z innego domu (O) | ✅ | Jedna polityka `for all to authenticated` z `using` i `with check` na `household_id = (select current_household())`. Test (l. 439–463): O nie czyta, nie zmienia i nie usuwa wierszy H w żadnej z 4 tabel; nie wstawi wiersza z `household_id = H` (42501) ani nie przeniesie swojej oferty do H. Tabele w H są niepuste, więc „0 wierszy” nie jest pozornym sukcesem. |
| Anon | ✅ | `revoke all … from public, anon, authenticated` + `grant … to authenticated`. Test: `has_table_privilege('anon', …, 'select, insert, update, delete, truncate, references, trigger')` (lista = „którekolwiek”), odczyt, wstawienie i usunięcie dają 42501. Dodatkowo oddzielnie „authenticated bez `sub`” widzi 0 wierszy (l. 501–505). |
| Użytkownik bez domu (L) | ✅ | `current_household()` = null → `household_id = null` → polityka fałszywa. Test akceptuje 42501 lub 23502 przy wstawianiu (kolejność kontroli RLS i NOT NULL zależy od wersji), co jest poprawnie ostrożne. |
| Cudze `listing_id` / `place_id` przez FK | ✅ | Złożone FK `(household_id, x_id) → (household_id, id)` zamyka obejście RLS przez kontrolę FK. Testy: pytanie i odległość O pod ofertą H → 23503; odległość O do miejsca H → 23503; A nie podepnie pytania pod ofertę O (l. 468). Wstawienie z jawnym `household_id = H` pada wcześniej na RLS (42501), co też jest sprawdzone. Na FK nie da się też sondować cudzych ofert, bo klucz zawiera `household_id` wywołującego. |
| Wyjście z domu | ✅ | Po usunięciu z `household_members` B widzi 0 i niczego nie zmieni (sekcja 8). |
| Kaskady | ✅ | Usunięcie miejsca / oferty / domu sprząta zależne wiersze, inny dom nietknięty. |
| Funkcja triggera | ✅ | Jedyna funkcja `flat_set_updated_at()` nie jest security definer, `execute` odebrane `public`, `anon` i `authenticated`; trigger działa mimo tego (test 28/29 z B). |
| Przypisanie `updated_at` przez klienta | ✅ | Test wysyła `updated_at = 1999` i sprawdza, że trigger ustawia `now()`. |

### Payloady realtime

Tego pliku testów nie da się użyć do sprawdzenia payloadów: sprawdza tylko członkostwo tabel w publikacji (`flat_listings`, `flat_questions`). Z przeglądu schematu i `js/data/listings.js`:

- 🟡 **R-1. `raw` (do 512 KB) jedzie w każdym evencie i w każdym `select("*")`.** `flat_listings.raw` ma limit `pg_column_size < 524288`, a lista ofert i szczegóły robią `select("*")` (`js/data/listings.js:76, 82`). Gdy v2 zacznie zapisywać `raw`, każda zmiana statusu i każde odświeżenie listy ściąga cały surowy HTML/JSON dla wszystkich ofert. Realtime ma też limit rozmiaru payloadu (w Supabase domyślnie rzędu 1 MB); zdarzenie z większym wierszem jest obcinane z błędem 413, a limit w bazie liczy rozmiar *skompresowany*, więc dobrze kompresujące się dane mogą wyjść ponad limit po rozpakowaniu. Nie sprawdziłem tego na żywej bazie. Rekomendacja dla kroku 8 / v2: lista bez `raw` (jawna lista kolumn), a `raw` czytane tylko na żądanie; opcjonalnie publikacja z listą kolumn (Postgres 15) bez `raw`.
- 🟡 **R-2. Zdarzenia DELETE nie podlegają RLS, a klient nasłuchuje bez filtra.** `js/data/listings.js:132–133` subskrybuje `postgres_changes` na tabelach bez `filter: household_id=eq.<id>`. INSERT i UPDATE są odfiltrowane przez RLS dla każdego subskrybenta, ale DELETE z definicji nie (wiersza już nie ma), więc każdy zalogowany użytkownik dostaje `id` usuwanych ofert i pytań z *cudzych* domów. Wyciek ogranicza się do losowego uuid, a klient i tak odświeża całość po każdym evencie, więc skutek to fałszywe odświeżenia, nie ujawnienie danych. Komentarz w `flat_schema.sql` („DELETE events carry only the id”) opisuje fakt, ale nie ryzyko. Rekomendacja: filtr `household_id=eq.<id>` dla INSERT/UPDATE oraz świadome ignorowanie obcych DELETE (albo oprzeć się na tym, że odświeżenie jest tanie, po rozwiązaniu R-1).
- 🟢 Klient odświeża dane po każdym evencie (`onChange({ table })`) zamiast składać stan z payloadu, więc nie grozi mu brak niezmienionych dużych kolumn w `payload.new` (TOAST). Warto zachować to założenie w kroku 3 (realtime listy); jeśli ktoś zacznie scalać `payload.new` lokalnie, `criteria`, `notes` i `raw` mogą w zdarzeniu UPDATE nie przyjść. To hipoteza z dokumentacji Realtime, nieprzetestowana tu.
- 🟢 Brak testu żywego realtime. Checklista do kroku 3–4T: dwa konta w jednym domu widzą nawzajem INSERT/UPDATE/DELETE; konto z innego domu nie dostaje INSERT/UPDATE; konto po wyjściu z domu przestaje dostawać zdarzenia.

## 3. Schemat Kuchni przed i po

**Nic z `flat_` nie dotyka obiektów Kuchni. PASS.**

- `~/Documents/code/kitchen/supabase/schema.sql`: ostatnia zmiana w repo Kuchni 20.11.2026 (`530bce5`), `git diff HEAD` pusty, sha1 `f02b1ca49cc722be246578756b1d86b99905dfc5`, 838 linii. Plik jest identyczny przed i po FlatHunt; FlatHunt go nie edytuje, bo repo FlatHunt go nie zawiera.
- Przejrzałem każdą instrukcję w `flat_schema.sql`. Wszystkie `create` / `alter` / `drop` / `revoke` / `grant` dotyczą obiektów `flat_*`. Z Kuchni tylko czyta: `current_household()` (wywołanie), `households(id)` (FK `on delete cascade`), `auth.users(id)` (FK `set null`), plus sprawdzenie na starcie, że `current_household()`, `households` i `household_members` istnieją.
- **Jedyny współdzielony obiekt to publikacja `supabase_realtime`**: `alter publication … add table` dla dwóch tabel `flat_`, tylko gdy ich tam nie ma. To jest dodawanie, nie zmiana istniejących wpisów. Kuchnia robi to samo wyłącznie przez `add table` (schema.sql l. 414–426, bez `set table` ani `drop table`), więc ponowne uruchomienie schematu Kuchni nie wyrzuci tabel `flat_` z publikacji.
- Brak pętli po wszystkich tabelach `public` w schemacie Kuchni (pętle mają jawne listy nazw), więc jej ponowne uruchomienie nie usunie polityk ani uprawnień `flat_`.
- Sprzężenie przez testy: `kitchen/supabase/tests.sql` sprawdza całe `public` (RLS na każdej tabeli, brak uprawnień anon do tabel i funkcji, brak TRUNCATE/REFERENCES/TRIGGER dla authenticated). Tabele i funkcja `flat_` je spełniają, co potwierdza 219/0 po uruchomieniu schematu FlatHunt. Konsekwencja na przyszłość: każdy nowy obiekt `flat_` musi te testy Kuchni też przechodzić (jest to też zaleta: łapią regresję).
- `flat_tests.sql` sprawdza od swojej strony, że żadna polityka ani trigger poza tabelami `flat_` nie wspomina `flat` (l. 194–207).
- Kuchnia nie ma RPC do opuszczenia ani usunięcia domu (tylko `create_household`, `join_household`, `new_household_code`, `rename_household`), więc kaskada z usunięcia domu nie uruchomi się z aplikacji, tylko z SQL Editora. Dane FlatHunt giną razem z domem, co jest zgodne z decyzją o kaskadach.
- 🟢 Granica prywatności FlatHunt to kod zaproszenia do domu w Kuchni (8 znaków `[A-Z0-9]`): kto dołączy do domu, czyta i zmienia wszystkie oferty, numery telefonów i notatki. To założenie D-01, zapisuję je tylko jako przypomnienie.

## 4. Decyzje z `docs/PROGRESS-1.md`

| Decyzja | Ocena | Uwaga |
|---|---|---|
| `source` = `otodom` / `olx` / `other`, domyślnie `other` | ✅ | Nowy portal wymaga zmiany `check`, ale `other` wystarcza do czasu parsera (v2). Krok 2 miał to rozjechane (`manual`), poprawione przez koordynatora. |
| Do zapisu wystarczy `url`, `title` albo `address` | ✅ | `flat_listings_identity_check`; przetestowane (oferta z samym adresem, i brak wszystkich trzech odrzucone). |
| Unikalny `(household_id, url)` | ✅ z uwagą 🟢 | Porównanie dosłowne: ten sam link z ukośnikiem na końcu, `?utm=…` albo `#…` to inny wiersz. UI powinno normalizować link przed zapisem. Bardzo długie linki ze znakami spoza ASCII mogą przekroczyć limit wiersza indeksu btree (54000), choć `char_length <= 2000`; w praktyce linki portali mają kilkaset znaków. |
| `floor` od −1, `floor <= floors_total` | ✅ | Test sprawdza 5 > 3; `floors_total = 0` jest dopuszczone (dziwne, ale nieszkodliwe). |
| Linki tylko `http(s)://` bez spacji | ✅ | Przetestowane `javascript:` i `data:`. To druga linia obrony; `esc()` i filtr w UI zostają obowiązkowe. |
| `contact_phone` tylko długość | ✅ | Zgodne z uzasadnieniem. Link `tel:` musi czyścić UI (do kroku 3). |
| `raw` obiekt albo tablica do 512 KB | 🟡 | Patrz R-1. |
| `flat_questions`: `criterion_key`, `position`, kopia stałego pytania przypięta do oferty | ✅ z uwagą 🟢 | Unikalność stałych pytań dotyczy tylko `listing_id is null`; kopię tego samego stałego pytania można więc dopisać do oferty wiele razy. Krok 6 (albo ten, który z tego skorzysta) powinien pilnować sam albo dostać częściowy unikalny indeks `(household_id, listing_id, lower(trim(text))) where origin = 'fixed' and listing_id is not null`. `criterion_key` ma wzorzec `^[a-z0-9_]{1,40}$`, więc klucze w `js/criteria.js` muszą być małymi literami bez myślnika i polskich znaków. |
| `flat_places`: `lat`/`lng` mogą być puste, `name_key`, `position` | ✅ | Drobiazg z `PROGRESS.md` potwierdzony: `listPlaces()` sortuje po `created_at` (`js/data/listings.js:123`), a miejsca mają `position`. |
| `flat_distances`, `nulls not distinct` | ✅ | Wymaga Postgresa 15+ (zapisane w nagłówku schematu; Supabase spełnia). Jedna odległość do przystanku na ofertę, zgodnie z „najbliższy przystanek”. |
| Wszystkie FK `flat_ → flat_` kaskadą | ✅ | Zgodne z „usunięcie domu działa bez kluczy odroczonych”; test kaskad przechodzi. |
| `flat_places` i `flat_distances` bez realtime | ✅ | Jawnie sprawdzone w teście (publikacja = dokładnie dwie tabele). |

## 5. Błędy tej samej klasy co trzy znalezione

### (a) Kolizje nazw constraintów z automatycznymi: brak aktualnych

Wyliczyłem nazwy automatyczne (`<tabela>_<kolumna>_check` dla każdej kolumny z `check` w linii, `_pkey`, `_key`, `_fkey`) i porównałem ze wszystkimi nazwami jawnymi w czterech tabelach oraz z `alter table … add constraint`. **Kolizji nie ma.** Wszystkie jawne nazwy to `…_coords_check`, `…_floor_vs_total_check`, `…_identity_check`, `…_scope_check`, `…_auto_key_check`, `…_kind_check`, `…_place_check`, `…_listing_fkey`, `…_place_fkey`; żadna nie odpowiada kolumnie z własnym checkiem. Nazwy indeksów nie kolidują z nazwami tabel ani constraintów unikalnych.

- 🟢 **Ukryte ryzyko tego samego wzorca:** `flat_listings_criteria_check` i `flat_listings_raw_check` mają dokładnie kształt nazwy automatycznej kolumny (`<tabela>_<kolumna>_check`). Dziś nie kolidują, bo kolumny `criteria` i `raw` nie mają checka w linii. Wystarczy, że ktoś dopisze `check (…)` przy tych kolumnach, a pojawi się ten sam błąd 42710 co przy `floor`. Rekomendacja: nazwy w rodzaju `…_criteria_valid_check`, albo komentarz przy kolumnach.
- 🟢 `create table if not exists` nie dodaje kolumn ani constraintów do istniejącej tabeli. Komentarz w nagłówku mówi „creates what is missing”, co jest prawdą tylko dla obiektów, nie kolumn. Każda zmiana tabel w kolejnych krokach (np. nowa kolumna) potrzebuje `alter table … add column if not exists` w osobnej sekcji. Constrainty `criteria` i `raw` już tak działają (drop + add).

### (b) `%` wewnątrz `format()`: brak aktualnych

Przejrzałem każde wywołanie `format(` w `flat_tests.sql` i `flat_schema.sql` (około 30). Jedyne `%` poza `%L` / `%I` / `%1$L` to cztery wzorce `ilike '%%current_household()%%'` (l. 175, 176, 232), poprawnie podwojone po poprawce. Reszta zapytań z `like`/`ilike` i `%` (l. 133, 141, 163, 190, 196–198, 206, 212, 222) idzie przez `ft_val($q$…$q$)` bez `format()`, więc pojedyncze `%` jest tam poprawne. W `flat_seed.sql` `like '%@example.com'` (l. 31) i `raise exception '… %'` (l. 41) nie przechodzą przez `format()`; w `raise` `%` jest celowym symbolem zastępczym i ma jeden argument.

- 🟢 Pułapka na przyszłość: każde nowe sprawdzenie w stylu `ft_val(format($q$ … ilike '%…%' … $q$, …))` musi podwajać `%`. Przydałby się komentarz w nagłówku `flat_tests.sql`.

### (c) Zabezpieczenia łamane przez „zamień wszystko”: jedno, już poprawione; reszta w porządku

- Aktualny strażnik w seedzie (`lower(v_email) like '%@example.com'`) nie zawiera dosłownie wartości domyślnej `ty@example.com`, więc zamiana tej wartości go nie rozbraja. To jest właśnie poprawka z `fix-1-floor-check`.
- 🟢 Strażnik nie przycina (`trim`), a wyszukiwanie tak (`lower(trim(v_email))`). E-mail z końcową spacją omija strażnika, ale potem i tak kończy się głośnym błędem „No Kitchen household for …”, więc skutek jest nieszkodliwy. Dla spójności `lower(trim(v_email))` w obu miejscach.
- 🟢 Zamiana samego `example.com` na np. `gmail.com` zmieni też wzorzec strażnika i jego komunikat, co zablokuje poprawny e-mail, ale głośno (błąd), nie po cichu. Dokument `SETUP-DB.md` mówi „wpisz e-mail w `v_email`”, nie „zamień wszystko”; można to dopisać jednym zdaniem.
- Seed jest idempotentny i bezpieczny przy pominięciu współrzędnych (`where excluded.lat is not null`); połówkowe współrzędne zatrzymuje `…_coords_check`. `select … into v_household` bez `strict` jest tu w porządku, bo w Kuchni `household_members.user_id` jest kluczem głównym (jeden dom na użytkownika), więc wynik jest jednoznaczny.
- Inne zabezpieczenia w testach, które mogłyby nie łapać regresji: **🟢 testy odrzuceń asercją tylko na `23514`** (l. 382, 397) nie sprawdzają, *który* check zadziałał. Gdyby np. `flat_listings_floor_vs_total_check` zniknął, a ten sam INSERT pękł na innym checku, test dalej będzie PASS. Dziś każdy z 31 wierszy łamie dokładnie jeden check, więc to ryzyko na przyszłość; rekomendacja: dopasowywać nazwę constraintu w komunikacie (`sqlerrm like '%flat_listings_floor_vs_total_check%'`, z podwojonym `%` w `format()`).
- 🟢 Nietestowane, ale mało groźne: `INSERT … ON CONFLICT (id) DO UPDATE` z cudzym `id` (upsert z klienta) daje 42501, co ujawnia tylko istnienie losowego uuid; ujawnienie `created_by` innej osoby jest bezskuteczne (kolumna „display only”, a klient może wpisać dowolne uuid użytkownika, więc nie jest to dowód autorstwa).

## 6. Podsumowanie znalezisk wg wagi

| # | Waga | Znalezisko | Kto |
|---|---|---|---|
| 1 | 🟡 | R-1: `raw` do 512 KB w `select("*")` i w payloadach realtime; limit mierzy rozmiar skompresowany | krok 3/8, przed v2 (parser) |
| 2 | 🟡 | R-2: DELETE nie podlega RLS, klient nasłuchuje bez filtra domu (wyciek tylko uuid, fałszywe odświeżenia) | krok 3/8 |
| 3 | 🟢 | „134” w `PROGRESS-1.md`, `SETUP-DB.md` (2×) → 133 | krok 8 / koordynator |
| 4 | 🟢 | Wzorzec nazw `…_criteria_check` i `…_raw_check` powtarza klasę błędu z `floor` | krok 8 |
| 5 | 🟢 | `create table if not exists` nie migruje kolumn; komentarz nagłówka mówi więcej, niż robi | przy pierwszej zmianie tabeli |
| 6 | 🟢 | Testy odrzuceń sprawdzają tylko kod 23514, nie nazwę constraintu | krok 8 |
| 7 | 🟢 | Unikalność `url` dosłowna; kopie stałych pytań na ofercie bez unikalności | UI (krok 3) / krok 6 |
| 8 | 🟢 | Strażnik w seedzie bez `trim`; dopisać do SETUP-DB, żeby nie używać „zamień wszystko” na `example.com` | krok 8 |
| 9 | 🟢 | `listPlaces()` sortuje po `created_at`, a nie `position` (już zapisane w `PROGRESS.md`) | krok 6 |
| 10 | 🟢 | Brak żywego testu realtime: checklista w sekcji 2 | 3–4T |

## 7. Co zostało nieprzetestowane

- Własne uruchomienie `flat_schema.sql`, `flat_tests.sql` i `flat_seed.sql` (brak Postgresa na tym Macu). Opieram się na wyniku z żywej bazy: 133 passed, 0 failed, oraz Kuchnia 219/0.
- Realtime na żywo (dwa konta, obce konto, wyjście z domu), limity rozmiaru payloadu (R-1), zachowanie TOAST w evencie UPDATE.
- Wydajność przy dużych `raw` i dużej liczbie ofert.
- Test ponownego uruchomienia schematu na bazie z danymi (idempotencja) poza tym, co pokazał pierwszy przebieg po poprawce.
