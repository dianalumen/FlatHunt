# FlatHunt — otwarte rozbieżności przed krokiem 1

Główne rozbieżności planu z Kuchnią zostały poprawione w planie 6.12.2026: vanilla JS zamiast Vite/React, własny `sw.js`, email + hasło zamiast magic linka, gospodarstwo z Kuchni zamiast `flat_households`, enumy jako `check`, Edge Functions dopiero w wersji 2. Poniżej to, co jeszcze zostało.

Legenda: 🔴 wymaga Twojej decyzji przed krokiem 1, 🟡 rekomendacja jest bezpieczna, wystarczy „ok”, 🟢 tylko informacja.

| # | Temat | Waga | Rekomendacja w jednym zdaniu |
| --- | --- | --- | --- |
| D-01 | Wspólny projekt Supabase i dom w Kuchni | 🔴 | Ten sam projekt co Kuchnia i HomeCafe, oboje w jednym domu (potwierdź, że partner jest w Twoim domu). |
| D-02 | Cena „łącznie” | 🔴 | Łącznie = czynsz najmu + opłaty administracyjne; kaucja i prowizja osobno. |
| D-03 | Przejścia statusów | 🟡 | W bazie tylko lista dozwolonych wartości, bez pilnowania kolejności; UI podpowiada następny krok. |
| D-04 | Skąd ładować Leaflet | 🟡 | Kopia Leaflet 1.9.4 w repo (`js/vendor/leaflet/`), żeby SW mógł ją trzymać offline. |
| D-05 | Zdjęcia ofert | 🟡 | W v1 tylko `photo_url` z portalu (link), bez kopiowania do Storage. |
| D-06 | Strefa czasowa prezentacji | 🟡 | `viewing_at timestamptz`, „dziś / jutro / później” liczone w Europe/Warsaw. |
| D-07 | Nominatim z przeglądarki | 🟡 | Geokodowanie tylko na przycisk przy zapisie, maks. 1 zapytanie/s, podpis OSM w apce. |
| D-08 | Konfiguracja Supabase i GitHub | 🟡 | Ty dodajesz adresy przekierowań, sekrety i źródło Pages (lista niżej). |
| D-09 | Wspólny origin i cache | 🟢 | SW Kuchni może skasować cache FlatHunt; nasz SW to odbudowuje, jak w HomeCafe. |
| D-10 | Kryteria jako JSON | 🟢 | Brak walidacji kluczy w bazie; pilnuje tego `js/criteria.js`. |

---

## D-01 Wspólny projekt Supabase i dom w Kuchni 🔴

- **Plan:** ten sam projekt co Kuchnia, tabele `flat_*`, dostęp przez gospodarstwo Kuchni.
- **Kuchnia:** README mówi „nowy projekt, niewspółdzielony”; HomeCafe świadomie od tego odstąpiła (decyzja D-01 z 2.12.2026).
- **Skutki:** te same konta i reset hasła, jedno *Site URL* (Kuchni), wspólna lista *Redirect URLs*. Konto spoza Twojego domu widzi zero wierszy. Partner w Twoim domu widzi i zmienia wszystkie mieszkania (tak ma być).
- **Rekomendacja:** zostać przy wspólnym projekcie. **Decyzja:** potwierdź, że partner jest w Twoim domu w Kuchni (sprawdza to zapytanie z `homecafe/docs/SETUP-DB.md`, sekcja 0).

## D-02 Cena „łącznie” 🔴

- **Plan:** karta i pinezka pokazują „cenę łącznie” (np. „4 750 zł”), ale nie mówi, co się na nią składa.
- **Rekomendacja:** `price` (czynsz najmu) + `admin_fee` (czynsz administracyjny z mediami, jeśli podany). Kaucja i prowizja to koszty jednorazowe, pokazywane osobno w szczegółach. Puste `admin_fee` = 0 z dopiskiem „bez opłat adm.?” w szczegółach.
- **Decyzja:** czy tak liczymy? Alternatywa: tylko `price`.

## D-03 Przejścia statusów 🟡

- **Plan:** kolejność statusów, plus „Odrzucone” i „Nieaktualna” z każdego etapu, zmiana jednym kliknięciem.
- **Rekomendacja:** w bazie tylko `check` z listą wartości. Kolejność podpowiada UI (chip „następny krok”), ale da się cofnąć pomyłkę. Trigger pilnujący przejść (jak w HomeCafe) tu nic nie chroni, bo oboje mają te same prawa.

## D-04 Skąd ładować Leaflet 🟡

- **Kuchnia/HomeCafe:** SW nie cache'uje innych originów (CDN), więc biblioteka z CDN nie działa offline. Budżet Kuchni: poza supabase-js nic ciężkiego.
- **Rekomendacja:** kopia `leaflet.js` + `leaflet.css` 1.9.4 w `js/vendor/leaflet/` (ok. 150 KB, licencja BSD-2), ładowana leniwie dopiero na ekranie Mapa. Kafelki i tak potrzebują sieci, więc offline mapa pokaże tylko pinezki na pustym tle. Alternatywa: CDN jak supabase-js, mapa offline nie działa wcale.

## D-05 Zdjęcia ofert 🟡

- **Plan:** `photo_url` i duże zdjęcia na kartach.
- **Ryzyko:** linki do zdjęć z portali mogą wygasnąć po zdjęciu ogłoszenia albo być blokowane spoza portalu.
- **Rekomendacja:** w v1 sam link; gdy zdjęcie się nie wczyta, karta pokazuje szary kafelek z ikoną. Kopia do Supabase Storage dopiero w wersji 2 (razem z zdjęciami z oględzin).

## D-06 Strefa czasowa prezentacji 🟡

- **Rekomendacja:** `viewing_at timestamptz`. Grupowanie „dziś / jutro / później” i godziny wyświetlane w Europe/Warsaw (`Intl.DateTimeFormat` z `timeZone`), nie w strefie telefonu.

## D-07 Nominatim z przeglądarki 🟡

- **Zasady usługi:** maks. 1 zapytanie/s, bez autouzupełniania przy każdym znaku, wymagany podpis OSM, identyfikujący Referer (przeglądarka wysyła go sama).
- **Rekomendacja:** geokodowanie tylko po zapisie albo na przycisk „Znajdź na mapie”, kolejka 1/s, wynik zapisany w `lat`/`lng`. Przy złym trafieniu pinezkę przesuwa się palcem.

## D-08 Konfiguracja Supabase i GitHub 🟡 (⏸ akcje po Twojej stronie)

1. *Supabase → Authentication → URL Configuration → Redirect URLs:* dopisać `https://dianalumen.github.io/FlatHunt/**` i `http://localhost:8000/**` (przed krokiem 2, potrzebne do resetu hasła).
2. *GitHub → FlatHunt → Settings → Secrets and variables → Actions:* `SUPABASE_URL` i `SUPABASE_KEY` (te same wartości co w Kuchni).
3. *GitHub → FlatHunt → Settings → Pages:* źródło „GitHub Actions”.
4. Screenshot referencji Doorway do promptu kroku 2.

## D-09 Wspólny origin i cache 🟢

SW Kuchni w `activate` kasuje każdy cache o innej nazwie niż własny. FlatHunt, jak HomeCafe, dotyka tylko cache z prefiksem `flathunt-` i przy pustym cache odbudowuje go albo pokazuje ekran offline. Ryzyko zaakceptowane w HomeCafe (D-11).

## D-10 Kryteria jako JSON 🟢

`criteria jsonb` nie ma walidacji kluczy w bazie (świadomie, żeby nowe kryterium nie wymagało migracji). Baza pilnuje tylko, że to obiekt i ma rozsądny rozmiar (`jsonb_typeof = 'object'`, `pg_column_size < 16 KB`). Znaczenie kluczy jest w `js/criteria.js`.
