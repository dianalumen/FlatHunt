# FlatHunt — specyfikacja (v1 + v2)

Kopia planu z dokumentu „Plan PWA: szukanie mieszkania”, stan na 6.12.2026: https://claude.ai/artifact/Qae2EUbAXDAJDATwMQ955Z
Plan sesji jest w `docs/PLAN.md`. Gdy coś tu kłóci się z Kuchnią, wygrywa Kuchnia, a rozbieżność trafia do `docs/DISCREPANCIES.md`.

## Cel i zakres

Prosta PWA dla dwóch osób. Wklejasz link do oferty, apka zapisuje mieszkanie, pokazuje je na mapie, liczy odległości i prowadzi przez oglądanie z listą kryteriów. Robiona tak jak Kuchnia i HomeCafe: Claude Code, Supabase, GitHub Pages. Repo `dianalumen/FlatHunt`.

**MVP (wersja 1)**

- Logowanie dwóch osób do wspólnej listy
- Przycisk „Dodaj ofertę”: link z OLX, Otodom i innych portali, dane wpisane ręcznie
- Lista zapisanych mieszkań z filtrem po statusie i zakładka Prezentacje z umówionymi oglądaniami
- Mapa wszystkich mieszkań, pinezka otwiera kartę z krótkim podsumowaniem
- Odległości w prostej wersji: linia prosta do Happa to Mame i centrum, przyciski do Google Maps z trasą oraz najbliższym Lidlem, galerią i przystankiem
- Status oferty: zapisane, wysłana wiadomość, umówione, obejrzane, odrzucone, złożona oferta, zakończona oferta, oferta nieaktualna
- Kryteria w sekcjach z oceną OK / nie / ? i automatycznie zebranymi brakami
- Tryb oglądania: pytania o braki + własne pytania i notatki

**Na później (wersja 2)**

Automatyczne pobieranie danych z linku, odległości i czasy liczone przez API, zdjęcia z oględzin, porównanie dwóch mieszkań obok siebie, osobne oceny każdej osoby, tryb kupna z innymi kryteriami.

## Stack i architektura

Frontend jest statyczny na GitHub Pages, dane i logowanie w Supabase. Wszystko, czego przeglądarka nie może zrobić sama (pobranie strony Otodom/OLX, zapytania do API z kluczem), idzie w wersji 2 przez Supabase Edge Functions.

| Warstwa | Wybór | Uwagi |
| --- | --- | --- |
| Frontend | Vanilla HTML + CSS + JS (ES modules), bez npm, bundlera i TypeScriptu | Układ repo 1:1 z Kuchni i HomeCafe: `index.html`, `app.js`, `js/`, `i18n/pl.js`, `modulepreload` dla każdego modułu, tryb `?demo` |
| PWA | `manifest.webmanifest` + własny `sw.js` (network-first, jak w Kuchni) | Cache `flathunt-vN`, kasuje tylko cache z własnym prefiksem; offline dla listy i trybu oglądania; ikony z `tools/make_icons.py` |
| Hosting | GitHub Pages + GitHub Actions (`pages.yml` z Kuchni) | Ścieżki względne i routing hash; `config.js` powstaje w workflow z sekretów `SUPABASE_URL` i `SUPABASE_KEY` |
| Baza i logowanie | Supabase (Postgres + Auth, email + hasło), supabase-js 2.57.4 jako UMD | Ten sam projekt i te same konta co w Kuchni; osobny `storageKey: "hunt.auth"`; tylko logowanie i reset hasła, bez rejestracji; tabele z prefiksem `flat_` |
| Pobieranie ofert (wersja 2) | Edge Function `parse-listing` | Omija CORS, parsuje Otodom i OLX |
| Odległości (wersja 2) | Edge Function `distances` | Overpass (OSM) szuka miejsc, OpenRouteService liczy trasy |
| Mapa | Leaflet 1.9.4 z CDN jsDelivr (przypięta wersja, ładowany leniwie) + kafelki CARTO Positron | Darmowe, bez klucza; wymagany podpis OSM i CARTO na mapie; offline mapa się nie ładuje (D-04) |
| Geokodowanie | Nominatim (OSM) | Adres → współrzędne, z limitem 1 zapytanie/s |

W wersji 1 apka łączy się tylko z Supabase, Nominatim i serwerem kafelków. Edge Functions dochodzą w wersji 2. Google Maps otwiera się jako zwykły link.

**Sekrety:** klucz OpenRouteService (i ewentualnie Google) tylko w sekretach Edge Functions (`supabase secrets set`), nigdy w kodzie frontendu. Do frontendu trafia tylko publiczny anon key.

## Model danych

Cztery tabele z prefiksem `flat_` w jednym idempotentnym pliku `supabase/flat_schema.sql` (tabela + RLS + grant + realtime razem), testy w `supabase/flat_tests.sql`. Gospodarstwo bierzemy z Kuchni: `households`, `household_members` i `current_household()`; oboje są w jednym domu, a partner dołącza kodem w Kuchni. Kryteria są w JSON w jednej kolumnie, więc nowe kryterium nie wymaga migracji. Każda tabela ma `id uuid default gen_random_uuid()`, `household_id not null default current_household()`, `created_by default auth.uid()` (tylko do wyświetlania), `created_at`, `updated_at` z triggerem.

| Tabela | Co trzyma | Najważniejsze kolumny |
| --- | --- | --- |
| `flat_listings` | Mieszkanie | `url`, `source`, `title`, `photo_url`, `price`, `admin_fee`, `storage_fee`, `parking_fee`, `deposit`, `commission`, `area_m2`, `rooms`, `floor`, `floors_total`, `address`, `lat`, `lng`, `available_from`, `status`, `criteria jsonb`, `viewing_at`, `contact_name`, `contact_phone`, `notes`, `raw jsonb` |
| `flat_distances` | Wyliczone odległości (wersja 2) | `listing_id`, `poi_type`, `poi_name`, `poi_lat`, `poi_lng`, `walk_min`, `bike_min`, `car_min`, `km`, `computed_at` |
| `flat_questions` | Pytania do oglądania | `listing_id` (null = stałe pytanie z ustawień), `text`, `answer`, `origin` (`auto` / `own` / `fixed`), `done` |
| `flat_places` | Stałe miejsca do mierzenia | `name` (Happa to Mame, Centrum), `lat`, `lng` |

**Cena łącznie** = `price` (czynsz najmu) + `admin_fee` (opłaty administracyjne) + `storage_fee` (komórka) + `parking_fee` (miejsce parkingowe); dwa ostatnie tylko, gdy są w ofercie. Kaucja i prowizja osobno, w szczegółach. Liczy jedna funkcja `totalPrice()` w JS (D-02).

Referencje w obrębie domu idą złożonym kluczem `(household_id, listing_id) → flat_listings (household_id, id)`, bo kontrola FK omija RLS. Tabel Kuchni nie zmieniamy, tylko czytamy `current_household()`.

```sql
-- Enumy jako check, nie create type (konwencja Kuchni)
status text not null default 'saved'
  check (status in ('saved','messaged','scheduled','viewed','rejected',
                    'offer_made','offer_closed','inactive'))

-- Jedna polityka na tabelę, jak w Kuchni
alter table public.flat_listings enable row level security;
drop policy if exists "household members" on public.flat_listings;
create policy "household members" on public.flat_listings
  for all to authenticated
  using (household_id = (select public.current_household()))
  with check (household_id = (select public.current_household()));

revoke all on public.flat_listings from public, anon, authenticated;
grant select, insert, update, delete on public.flat_listings to authenticated;
```

Format `criteria`: `{"winda": {"v": "ok"}, "hala": {"v": "?", "note": "zapytać"}, "pietro": {"v": "ok", "value": 2}}`. Wartości: `ok`, `no`, `?`. Brak klucza oznacza brak informacji i trafia do pytań na oglądanie.

Realtime na `flat_listings` i `flat_questions`, żeby zmiany jednej osoby od razu pokazywały się drugiej. Jeden kanał na dom: `flat-<household_id>`.

## Dodawanie oferty

**Wersja 1:** bez parsera. Formularz z polami z `flat_listings`, link do ogłoszenia zapisany jako przycisk „Otwórz ogłoszenie”. Wszystko poniżej to wersja 2.

Wklejasz link, Edge Function `parse-listing` pobiera stronę i zwraca gotowy formularz. Wszystko, czego nie udało się odczytać, zostaje puste do uzupełnienia ręcznie. Zapis zawsze idzie przez formularz, więc da się poprawić każde pole.

1. Przycisk „+” (czarna pigułka) → pole „Wklej link”, obok przycisk „Wpisz ręcznie”.
2. Apka rozpoznaje portal po domenie i woła `parse-listing`.
3. Formularz pokazuje pobrane pola i zaznacza puste.
4. Zapis → geokodowanie adresu (jeśli portal nie dał współrzędnych) → w tle `distances`.

| Portal | Skąd brać dane | Co zwykle się uda |
| --- | --- | --- |
| Otodom | JSON w `<script id="__NEXT_DATA__">` (obiekt `ad`) | cena, czynsz, kaucja, m², pokoje, piętro, ogrzewanie, rok budowy, udogodnienia (winda, balkon, garaż, piwnica, meble, klima, rolety), współrzędne, zdjęcia |
| OLX | JSON-LD + `window.__PRERENDERED_STATE__` (parametry ogłoszenia) | cena, czynsz, m², pokoje, poziom, umeblowanie, winda, parking, zwierzęta, współrzędne (przybliżone) |
| Inne | tagi `og:title`, `og:image`, `og:description` | tytuł, zdjęcie, opis, reszta ręcznie |

Udogodnienia z portalu od razu wypełniają kryteria (np. `winda: ok`, ogrzewanie gazowe → `ogrzewanie_miejskie: no`). Surowy JSON w kolumnie `raw`, żeby przy zmianie parsera móc przeliczyć stare oferty.

Dodatek: na Androidzie `share_target` w manifeście pozwala udostępnić ogłoszenie z aplikacji Otodom/OLX prosto do PWA. iOS tego nie obsługuje, tam zostaje wklejanie.

## Mapa i odległości

**Wersja 1:** bez Edge Functions i kluczy API.

- Współrzędne: adres zamieniany na punkt przez Nominatim prosto z apki albo pinezka postawiona palcem na mapie.
- Odległość w linii prostej do Happa to Mame i centrum liczona w przeglądarce (wzór haversine).
- Przyciski otwierają Google Maps: trasa do wybranego miejsca (`/maps/dir/?api=1&origin=…&destination=…&travelmode=walking|bicycling|driving|transit`) i wyszukiwanie w okolicy (`/maps/search/Lidl/@LAT,LNG,15z`, tak samo galeria handlowa i przystanek).

Niżej wersja 2 z czasami liczonymi automatycznie. Odległości liczą się raz, przy zapisie oferty, i zostają w bazie. Mapa tylko je odczytuje.

**Mapa**

- Leaflet, jasne kafelki, pinezka = pigułka z łączną ceną (np. „4 750 zł”), kolor kropki według statusu.
- Klik w pinezkę → karta od dołu: zdjęcie, cena łącznie, m², pokoje, piętro, status, 3 najważniejsze odległości, przycisk „Otwórz”.
- Filtr statusu nad mapą (te same chipy co na liście), domyślnie ukryte „odrzucone” i „nieaktualne”.

**Co mierzymy**

| Cel | Jak szukać (Overpass / OSM) | Promień |
| --- | --- | --- |
| Najbliższy Lidl | `shop=supermarket` + `brand=Lidl` | 3 km |
| Najbliższa galeria | `shop=mall` | 6 km |
| Najbliższy przystanek | `highway=bus_stop`, `railway=tram_stop` | 800 m |
| Happa to Mame | stały punkt z `flat_places`, ustawiony raz w ustawieniach | – |
| Centrum | stały punkt (np. Stary Rynek), też w ustawieniach | – |

Dla Lidla, galerii i przystanku funkcja bierze 3 najbliższe punkty w linii prostej, liczy trasę pieszą i zapisuje najkrótszą. Przy przystanku zapisuje też nazwę i typ (tramwaj/autobus).

**Pieszo, rower, auto (wersja 2)**

- OpenRouteService (profile `foot-walking`, `cycling-regular`, `driving-car`): darmowy klucz, wystarczy przy kilkudziesięciu ofertach.
- Komunikacja miejska: ORS jej nie liczy. Przycisk otwiera Google Maps z `travelmode=transit`.
- Wariant z Google Distance Matrix API do decyzji później, ORS na start wystarczy.

W karcie mieszkania odległości mają formę wiersza ikon (pieszo 12 min · rower 5 min · auto 4 min), każda klikalna do Google Maps.

## Statusy, kryteria i tryb oglądania

Każde kryterium ma jedną z trzech wartości: OK, nie albo ?. Brak wartości lub „?” automatycznie trafia do pytań na oglądanie. Na liście przy każdym mieszkaniu widać licznik, np. „11/14 OK · 2 ?”.

**Statusy**

Zapisane → Wysłana wiadomość → Umówione → Obejrzane → Złożona oferta → Zakończona oferta. Z każdego etapu można przejść do „Odrzucone” albo „Oferta nieaktualna”. Status zmienia się jednym kliknięciem w chip na karcie. Przy zmianie na „Umówione” apka pyta o datę, godzinę i kontakt, a oferta trafia do zakładki Prezentacje.

**Kryteria w sekcjach**

| Sekcja | Kryterium | Jak oceniane | Waga |
| --- | --- | --- | --- |
| Umowa i koszty | Prowizja | tak/nie + kwota; OK, gdy brak prowizji | musi |
| Umowa i koszty | Możliwość wypowiedzenia | OK / nie / ? | musi |
| Umowa i koszty | Dostępne od | data; OK, gdy do 31.01.2027 | musi |
| Układ | Metraż | liczba; OK, gdy powyżej 65 m² | musi |
| Układ | Liczba pokoi | liczba; OK przy 3–4 | musi |
| Układ | Piętro | liczba; OK przy 1–3, parter tylko z roletami | musi |
| Układ | Pomieszczenie gospodarcze | OK / nie / ? | plus |
| Układ | 2. WC | OK / nie / ? | plus |
| Układ | Garderoba | OK / nie / ? | plus |
| Układ | Miejsce do przechowywania | metry bieżące szaf + OK / nie | musi |
| Komfort | Klimatyzacja / rolety | OK / nie / ? | musi |
| Komfort | Okna północ–południe | OK / nie / ? | plus |
| Komfort | Balkon / taras | OK / nie / ? | musi |
| Komfort | Ogrzewanie miejskie | OK / nie / ? | musi |
| Komfort | Dźwiękoszczelność / brak okien na ruchliwą ulicę | OK / nie / ? | musi |
| Budynek | Hala garażowa | OK / nie / ? | musi |
| Budynek | Komórka / piwnica | OK / nie / ? | musi |

Lista kryteriów w jednym pliku konfiguracyjnym (`js/criteria.js`: klucz, nazwa, sekcja, typ, waga, próg). Dodanie kryterium, np. windy, to jedna linijka, a później da się zrobić osobny zestaw dla kupna.

**Tryb oglądania**

- Pełny ekran, duże przyciski OK / nie / ? przy każdym kryterium, sekcje rozwijane.
- Na górze „Do zapytania”: wszystkie braki z kryteriów jako lista do odhaczania.
- Pod spodem stałe pytania (edytowalne w ustawieniach), np. „Czy słychać ulicę przy zamkniętych oknach?”, „Na co wychodzi balkon?”, „Jakie są zapisy o wypowiedzeniu?”, „Czy właściciel może zabrać część mebli?”.
- Pole na własne pytania i notatki do tej konkretnej oferty.
- Przycisk „Zakończ oglądanie” zmienia status na „Obejrzane”.
- Działa offline, zapis synchronizuje się po powrocie zasięgu.

## Design

Wygląd jest własny, mechanika z Kuchni: kolory tylko przez zmienne CSS, tylko tryb jasny w v1, cel dotyku min. 44 px, teksty UI wyłącznie w `i18n/pl.js`. Styl z referencji Doorway: białe tło, jasnoszare karty, czarne pigułki jako jedyny mocny akcent, duże zdjęcia, prawie bez tekstu. Ikona zamiast etykiety wszędzie, gdzie się da.

| Token | Wartość | Gdzie |
| --- | --- | --- |
| Tło | `#FFFFFF` | całe ekrany |
| Powierzchnia | `#F2F2F3` | karty, pola wyszukiwania, kafelki parametrów |
| Akcent | `#111111` | główny przycisk, aktywny chip, dolna nawigacja |
| Tekst | `#111111` / drugorzędny `#8A8A8E` | |
| Statusy | pastelowe tło + ciemny tekst (zielony, żółty, niebieski, szary, czerwony) | chipy jak „Eco Certified” / „New Listing” |
| Zaokrąglenia | karty 24 px, kafelki 16 px, przyciski i chipy pełna pigułka | |
| Font | Inter 400/600 z Google Fonts (display=swap, ładowany nieblokująco), fallback systemowy; 600 dla nazw i cen, 400 dla reszty; polskie znaki sprawdzone testem | |
| Odstępy | siatka 8 px, marginesy ekranu 20 px | |

**Ekrany**

- **Lista:** logo apki, pole szukania, chipy statusów, duże karty ze zdjęciem, chipem statusu, ceną łącznie i ulicą.
- **Mapa:** mapa na cały ekran, pinezki z ceną, karta od dołu po kliknięciu.
- **Prezentacje:** umówione oglądania pogrupowane na dziś, jutro i później; w wierszu godzina, ulica, miniatura, kontakt z przyciskiem „Zadzwoń”, trasa w Google Maps i wejście w tryb oglądania. Plakietka z liczbą nadchodzących prezentacji na ikonie w menu.
- **Szczegóły:** zdjęcie na górze z przyciskami w kółkach (wstecz, link do ogłoszenia, menu), cena, kafelki parametrów (m², pokoje, piętro, ogrzewanie), odległości, kryteria w sekcjach, na dole przyklejone przyciski „Zadzwoń” i „Tryb oglądania”.
- **Dodaj:** jedno pole na link, pod nim formularz.
- **Ustawienia:** stałe miejsca (Happa to Mame, centrum), stałe pytania, konto i wylogowanie (partner dołącza do domu kodem w Kuchni).

Dolna nawigacja jak w referencji: czarna pływająca pigułka z ikonami Lista, Mapa, Dodaj, Prezentacje, Ustawienia; aktywna pozycja w białej pigułce z podpisem. Screenshot referencji: `docs/reference/doorway.webp`.

## Ryzyka i ograniczenia

| Ryzyko | Co się dzieje | Co z tym zrobić |
| --- | --- | --- |
| Otodom/OLX zmieni strukturę strony | parser przestaje wypełniać pola | formularz ręczny zawsze działa; `raw` pozwala przeliczyć stare oferty po poprawce |
| Portal blokuje zapytania z serwera | `parse-listing` dostaje 403 lub stronę bez danych | prawdziwy nagłówek User-Agent, tylko pojedyncze zapytania na żądanie; przy blokadzie zostaje wklejanie danych |
| Regulaminy portali | automatyczne pobieranie stron może być niezgodne z regulaminem | pobieraj tylko to, co sama wklejasz, do prywatnego użytku, bez masowego przeglądania |
| Limity darmowych API | Nominatim 1 zapytanie/s, Overpass i ORS z dziennymi limitami | licz raz przy zapisie, cache w `flat_distances`, przycisk „przelicz” tylko ręcznie |
| Współrzędne z OLX są przybliżone | odległości mogą być przesunięte o kilkaset metrów | pinezkę można przeciągnąć na mapie, potem przeliczyć |
| Klucze w kodzie | klucz API widoczny publicznie na GitHub Pages | klucze tylko w sekretach Edge Functions, do frontendu wyłącznie anon key |
| Wspólna baza z Kuchnią | zmiany RLS albo migracja mogą zepsuć drugą apkę | osobne tabele `flat_*`, migracje tylko dodają, nic nie zmieniają w tabelach Kuchni |
| Wspólny origin `dianalumen.github.io` z Kuchnią i HomeCafe | service worker Kuchni kasuje cache innych apek, wspólny localStorage | własny prefiks cache (`flathunt-vN`), `storageKey` `hunt.auth` i klucze `hunt.*`; ryzyko świadomie akceptujemy jak w HomeCafe |

Koszty: przy tej skali wszystko mieści się w darmowych planach Supabase, GitHub Pages, OSM i OpenRouteService.
