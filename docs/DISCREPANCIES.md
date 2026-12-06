# FlatHunt — rozbieżności i decyzje

Główne rozbieżności planu z Kuchnią zostały poprawione w planie 6.12.2026: vanilla JS zamiast Vite/React, własny `sw.js`, email + hasło zamiast magic linka, gospodarstwo z Kuchni zamiast `flat_households`, enumy jako `check`, Edge Functions dopiero w wersji 2. Poniżej to, co jeszcze zostało.

Legenda: 🔴 wymagało decyzji, 🟡 rekomendacja bezpieczna, 🟢 tylko informacja. **Decyzje z 6.12.2026** są w kolumnie „Ustalenie”; 🟡 bez odpowiedzi przyjęte zgodnie z rekomendacją (do zmiany w każdej chwili).

| # | Temat | Waga | Ustalenie |
| --- | --- | --- | --- |
| D-01 | Wspólny projekt Supabase i dom w Kuchni | 🔴 | **TAK:** ten sam projekt, oboje w jednym domu w Kuchni. |
| D-02 | Cena „łącznie” | 🔴 | **Łącznie = czynsz najmu + opłaty administracyjne + komórka + miejsce parkingowe**, te dwa ostatnie tylko gdy są w ofercie; kaucja i prowizja osobno. |
| D-03 | Przejścia statusów | 🟡 | W bazie tylko lista dozwolonych wartości, bez pilnowania kolejności; UI podpowiada następny krok. |
| D-04 | Skąd ładować Leaflet | 🟡 | **Zmiana rekomendacji:** z CDN jsDelivr w przypiętej wersji 1.9.4, jak supabase-js; bez kopii w repo. |
| D-05 | Zdjęcia ofert | 🟡 | W v1 tylko `photo_url` z portalu (link), bez kopiowania do Storage. |
| D-06 | Strefa czasowa prezentacji | 🟡 | `viewing_at timestamptz`, „dziś / jutro / później” liczone w Europe/Warsaw. |
| D-07 | Nominatim z przeglądarki | 🟡 | Geokodowanie tylko na przycisk przy zapisie, maks. 1 zapytanie/s, podpis OSM w apce. |
| D-08 | Konfiguracja Supabase i GitHub | 🟡 | **Zrobione** (6.12.2026); screenshot w `docs/reference/doorway.webp`. |
| D-09 | Wspólny origin i cache | 🟢 | SW Kuchni może skasować cache FlatHunt; nasz SW to odbudowuje, jak w HomeCafe. |
| D-10 | Kryteria jako JSON | 🟢 | Brak walidacji kluczy w bazie; pilnuje tego `js/criteria.js`. |
| D-11 | Kafelki mapy | 🟡 | **Zmiana 6.12.2026:** CARTO Positron zaczął wymagać klucza API (kafelek „API KEY REQUIRED”). Zamiast niego Esri World Light Gray Canvas (baza + warstwa podpisów), bez klucza, podpis Esri i OSM. Plan B: kafelki OSM (`tile.openstreetmap.org`), kolorowe. |

---

## D-01 Wspólny projekt Supabase i dom w Kuchni 🔴

- **Plan:** ten sam projekt co Kuchnia, tabele `flat_*`, dostęp przez gospodarstwo Kuchni.
- **Kuchnia:** README mówi „nowy projekt, niewspółdzielony”; HomeCafe świadomie od tego odstąpiła (decyzja D-01 z 2.12.2026).
- **Skutki:** te same konta i reset hasła, jedno *Site URL* (Kuchni), wspólna lista *Redirect URLs*. Konto spoza Twojego domu widzi zero wierszy. Partner w Twoim domu widzi i zmienia wszystkie mieszkania (tak ma być).
- **Rekomendacja:** zostać przy wspólnym projekcie. **Decyzja:** potwierdź, że partner jest w Twoim domu w Kuchni (sprawdza to zapytanie z `homecafe/docs/SETUP-DB.md`, sekcja 0).

## D-02 Cena „łącznie” 🔴 → ustalone

- **Plan:** karta i pinezka pokazują „cenę łącznie” (np. „4 750 zł”), bez definicji.
- **Ustalenie (6.12.2026):** łącznie = `price` (czynsz najmu) + `admin_fee` (opłaty administracyjne) + `storage_fee` (komórka) + `parking_fee` (miejsce parkingowe). Komórka i parking wchodzą do sumy tylko, gdy są w ofercie (kolumna niepusta); puste pole liczy się jako 0. Kaucja (`deposit`) i prowizja (`commission`) to koszty jednorazowe, pokazywane osobno w szczegółach.
- **Skutek dla kroku 1:** dwie nowe kolumny `storage_fee numeric` i `parking_fee numeric` w `flat_listings` (nullable, `>= 0`). Sumę liczy jedna funkcja w JS (`totalPrice()` w `js/data/listings.js`), nie baza, żeby lista, mapa i szczegóły liczyły tak samo.
- **Do rozważenia przy kryteriach (krok 4):** gdy komórka albo parking są w ofercie za dopłatą, kryteria „Komórka / piwnica” i „Hala garażowa” można od razu ustawić na OK.

## D-03 Przejścia statusów 🟡

- **Plan:** kolejność statusów, plus „Odrzucone” i „Nieaktualna” z każdego etapu, zmiana jednym kliknięciem.
- **Rekomendacja:** w bazie tylko `check` z listą wartości. Kolejność podpowiada UI (chip „następny krok”), ale da się cofnąć pomyłkę. Trigger pilnujący przejść (jak w HomeCafe) tu nic nie chroni, bo oboje mają te same prawa.

## D-04 Skąd ładować Leaflet 🟡 → CDN

- **Pierwsza rekomendacja** (kopia w `js/vendor/leaflet/`) miała jeden cel: żeby service worker trzymał bibliotekę w cache, bo nie cache'uje plików z innych originów. Ale bez sieci i tak nie ma kafelków mapy ani geokodowania, więc offline mapa byłaby pustym tłem z pinezkami. Zysk jest pomijalny, a kopia to 150 KB obcego kodu w repo do aktualizowania ręcznie.
- **Ustalenie:** Leaflet 1.9.4 z jsDelivr w przypiętej wersji (`leaflet.js` + `leaflet.css`, z atrybutem `integrity`), ładowany leniwie dopiero przy pierwszym wejściu na ekran Mapa. Tak samo jak supabase-js w Kuchni. Offline ekran Mapa pokazuje komunikat „Mapa potrzebuje internetu”; lista i tryb oglądania działają offline normalnie.

## D-05 Zdjęcia ofert 🟡

- **Plan:** `photo_url` i duże zdjęcia na kartach.
- **Ryzyko:** linki do zdjęć z portali mogą wygasnąć po zdjęciu ogłoszenia albo być blokowane spoza portalu.
- **Rekomendacja:** w v1 sam link; gdy zdjęcie się nie wczyta, karta pokazuje szary kafelek z ikoną. Kopia do Supabase Storage dopiero w wersji 2 (razem z zdjęciami z oględzin).

## D-06 Strefa czasowa prezentacji 🟡

- **Rekomendacja:** `viewing_at timestamptz`. Grupowanie „dziś / jutro / później” i godziny wyświetlane w Europe/Warsaw (`Intl.DateTimeFormat` z `timeZone`), nie w strefie telefonu.

## D-07 Nominatim z przeglądarki 🟡

- **Zasady usługi:** maks. 1 zapytanie/s, bez autouzupełniania przy każdym znaku, wymagany podpis OSM, identyfikujący Referer (przeglądarka wysyła go sama).
- **Rekomendacja:** geokodowanie tylko po zapisie albo na przycisk „Znajdź na mapie”, kolejka 1/s, wynik zapisany w `lat`/`lng`. Przy złym trafieniu pinezkę przesuwa się palcem.

## D-08 Konfiguracja Supabase i GitHub 🟡 → zrobione

Zrobione po Twojej stronie 6.12.2026: Redirect URLs (`https://dianalumen.github.io/FlatHunt/**`, `http://localhost:8000/**`), sekrety `SUPABASE_URL` i `SUPABASE_KEY` w repo, źródło Pages „GitHub Actions”. Screenshot referencji Doorway leży w `docs/reference/doorway.webp` (do promptu kroku 2).

## D-09 Wspólny origin i cache 🟢

SW Kuchni w `activate` kasuje każdy cache o innej nazwie niż własny. FlatHunt, jak HomeCafe, dotyka tylko cache z prefiksem `flathunt-` i przy pustym cache odbudowuje go albo pokazuje ekran offline. Ryzyko zaakceptowane w HomeCafe (D-11).

## D-10 Kryteria jako JSON 🟢

`criteria jsonb` nie ma walidacji kluczy w bazie (świadomie, żeby nowe kryterium nie wymagało migracji). Baza pilnuje tylko, że to obiekt i ma rozsądny rozmiar (`jsonb_typeof = 'object'`, `pg_column_size < 16 KB`). Znaczenie kluczy jest w `js/criteria.js`.
