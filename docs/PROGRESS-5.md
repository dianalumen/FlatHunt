# FlatHunt — postęp: krok 5 (mapa i odległości w linii prostej)

Gałąź `step-5-map` (z `origin/main` = `dfa7453`), worktree `.claude/worktrees/step-5-map`. Nie wypchnięta.

## Zrobione (6.12.2026)

- `js/shared/geo.js`: `hasCoords`, `haversineKm`, `fmtDistance` (850 m / 1,2 km / 13 km, spacja niełamliwa), `nearestPlaces`, `gmapsRoute(from, to, mode)` dla `walking | bicycling | driving | transit`, `gmapsNearby(query, at)` (`/maps/search/<q>/@lat,lng,15z`), `throttle(ms)` (kolejka: zadania jedno po drugim, start do startu co najmniej `ms`, błąd nie blokuje kolejki), `geocode(q)` (Nominatim `jsonv2`, `limit=1`, `countrycodes=pl`, jedna wspólna kolejka 1,1 s), `loadLeaflet()` (CSS i JS Leaflet 1.9.4 z jsDelivr z `integrity` + `crossorigin`, limit 15 s, po błędzie tagi są usuwane i można spróbować znowu).
- `js/data/places.js`: `savePlaceCoords(id, lat, lng)` dla `?demo` i Supabase (czytanie zostaje w `listPlaces()`). Krok 6 (ustawienia miejsc) może tu dopisać resztę.
- `js/views/map.js`:
  - Mapa na cały ekran, kafelki CARTO Positron, podpis OSM + CARTO nad pigułką nawigacji. Leaflet ładuje się dopiero przy wejściu na Mapę.
  - Offline albo nieudane ładowanie Leafleta: ekran „Mapa potrzebuje internetu” z „Spróbuj ponownie”, a po zdarzeniu `online` mapa wczytuje się sama.
  - Pinezki-pigułki z `totalPrice()` i kropką w kolorze statusu (te same tony co `STATUS_TONE` z kroku 3). Wybrana pinezka jest czarna. Stałe miejsca z `flat_places` jako czarne etykiety z domkiem, nieklikalne.
  - Chipy statusów nad mapą (tylko statusy, które mają oferty, z liczbą), domyślnie bez `rejected` i `inactive`, wybór zapisany w `hunt.mapShown`. Żółty chip „Bez pinezki: n” liczy oferty bez `lat/lng` (z widocznych statusów) i stałe miejsca bez współrzędnych.
  - Karta od dołu: zdjęcie (tylko `http(s)`, `referrerpolicy=no-referrer`, przy błędzie kafelek z domkiem), cena łącznie, adres, chip statusu, m² / pokoje / piętro, do 3 najbliższych stałych miejsc w linii prostej, każde z 4 linkami trasy, „W okolicy”: Lidl, Galeria, Przystanek. Zamykanie: ×, stuknięcie w mapę, Escape, przeciągnięcie w dół. „Otwórz” pojawia się tylko, gdy istnieje trasa `detail` (krok 4), i prowadzi do `#detail/<id>`.
  - Ustawianie pinezki (D-07): z listy „Bez pinezki”, z karty („Przesuń pinezkę” / „Ustaw pinezkę”) albo z noty o miejscach bez współrzędnych. Pole z adresem albo nazwą i przycisk „Znajdź” (Nominatim tylko na kliknięcie, nigdy masowo przy starcie) albo „Wskaż na mapie” (stuknięcie). Potem przeciągana pinezka i pasek „Anuluj / Zapisz tutaj”. Zapis przez `saveListing({ id, lat, lng })` albo `savePlaceCoords`, współrzędne zaokrąglone do 6 miejsc.
  - Realtime przez `subscribe()`; `unmount` zdejmuje subskrypcję, nasłuchy i `map.remove()`.
- Wspólne pliki tylko w sekcji `step 5`: klucze `map_*` na końcu `i18n/pl.js`, style pod `/* step 5 */` w `styles.css`. `routes.js` bez zmian (trasa `map` była już w kroku 2). `sw.js`, `index.html` bez zmian.
- `?demo`: oferta `demo-4` (Święty Marcin 30) nie ma już `lat/lng`, żeby było widać „Bez pinezki” i geokodowanie. `tests/listings.html` tego nie sprawdza, więc dalej przechodzi.
- `tests/geo.html`: `hasCoords`, haversine na znanych odległościach, formatowanie, `nearestPlaces`, URL-e Google Maps, przypięcie Leafleta z SRI, `throttle` z udawanym zegarem, `geocode` z podstawionym `fetch` (idzie przez prawdziwą kolejkę, więc trwa ok. 2 s).

## Sprawdzone

- Hashe SRI policzone z plików na jsDelivr: `leaflet.js` `sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=`, `leaflet.css` `sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=`.
- Składnia wszystkich zmienionych plików JS (JavaScriptCore przez `osascript`, bez `node`).
- Synchroniczne testy z `tests/geo.html` uruchomione w JavaScriptCore: wszystkie przechodzą (po poprawce oczekiwanej wartości demo-1 → Centrum na 2,6 km).

## Nie sprawdzone

**Przeglądarka nie działała.** Serwer z kopii w scratchpadzie wystartował (`python3 -m http.server 8765`) i dostał żądanie `/tests/geo.html`, ale panel przeglądarki odmawiał nawigacji („navigation … was denied or failed”, „Policy check in progress”), bo sesja nie była otwarta w żadnym oknie. Niesprawdzone są więc:
- `tests/geo.html` w przeglądarce, w tym asynchroniczne testy `throttle` i `geocode`.
- Ekran Mapa w `?demo` przy 375 px: pinezki, chipy, karta, pasek ustawiania, podpis nad pigułką, baner demo nad chipami.
- Prawdziwe zapytanie do Nominatim (CORS, Referer) i kafelki CARTO.
- Ekran offline (DevTools → Offline) i automatyczny powrót po `online`.

To dobry zakres dla 5T albo dla sesji koordynującej z działającą przeglądarką.

## Uwagi dla scalania i dalszych kroków

- Tony statusów są skopiowane z `js/shared/status-flow.js` z kroku 3 (jeszcze niescalonego). Po scaleniu obu kroków warto, żeby `map.js` importował `STATUS_TONE` zamiast trzymać kopię (krok 8).
- `map.js` importuje `routes` z `./routes.js` (import cykliczny), ale czyta go dopiero przy renderze karty, więc kolejność ładowania nie ma znaczenia.
- Kolory kropek (`--dot-*`) są lokalne w `.map-screen`, bo pastelowe tła statusów są za jasne na małą kropkę.
- Ceny na pinezkach: lokalny formatter `price()` z grupowaniem także dla 4 cyfr („5 200 zł”), bo `pl-PL` w `toLocaleString` nie grupuje liczb czterocyfrowych. Gdy pojawi się wspólny `fmtPrice` (CONVENTIONS §6), podmienić.
- Miejsca bez współrzędnych z seeda (Happa to Mame, Centrum): ustawiane z mapy (Nominatim po nazwie albo stuknięcie). Nazwa „Happa to Mame” może nie dać trafienia w Nominatim, wtedy zostaje stuknięcie w mapę.
- `.claude/launch.json` w worktree (serwer podglądu na porcie 8765) jest lokalny i niezacommitowany.

## Poprawki po deployu (6.12.2026, gałąź `fix-5-map` od `origin/main` = `ab43902`)

Zgłoszenia użytkowniczki: „mapa nie działa”, „raz zapisałam pinezkę, potem nic już nie mogę ustawić”, „cały czas muszę przybliżać na Poznań”.

- **Kafelki (po #8):** kafelki Esri Base i Reference zwracają 200 (także z `Referer` github.io i na z17), Nominatim odpowiada z `Access-Control-Allow-Origin: *`, wdrożony `map.js` ma już Esri i nie zostały w nim `{s}` ani `{r}`. W kodzie mapy nie znalazłem nic więcej do poprawy; „nie działa” to najpewniej kafelki CARTO (już naprawione), pusty widok Polski i problem z pinezkami poniżej.
- **Zapis pinezki:** każde zdarzenie realtime wywoływało `reload()`, a ten przepisywał przez `innerHTML` chipy, otwartą kartę albo listę „Bez pinezki” i wszystkie znaczniki. Przy pętli zapisu kryteriów (naprawionej w #8) działo się to ciągle, więc stuknięcia w „Bez pinezki”, „Ustaw”, „Przesuń pinezkę” i w pinezki trafiały w podmienione elementy i przepadały. Do tego starszy `reload` mógł skończyć się po nowszym i narysować dane bez świeżej pinezki. Poprawki:
  - numer sekwencji w `reload()`: rysowany jest tylko najnowszy wynik;
  - `setHtml()`: chipy i karta zmieniają się tylko przy innym HTML-u, a znaczniki tylko przy innej sygnaturze (id, współrzędne, status, cena, wybór);
  - `reload()` nie rusza karty, gdy trwa stawianie pinezki;
  - błąd zapisu zostawia tryb stawiania i aktywny przycisk „Zapisz tutaj”, a w konsoli jest `console.error`;
  - `geocode()` ma limit 10 s (`AbortController`), więc zawieszone zapytanie nie blokuje na zawsze wspólnej kolejki 1/s.
- **Widok startowy:** `startView()` w `geo.js`: ostatni widok z `hunt.mapView` (zapisywany przy `moveend`, sprawdzany przez `parseView()`), inaczej oferty z pinezką (`fitBounds`, przy jednej ofercie zoom 15), inaczej Poznań 52.406, 16.925, zoom 12. Polska jako widok startowy zniknęła.
- `tests/geo.html`: +13 sprawdzeń (`startView`, `parseView`, limit czasu `geocode` i działająca kolejka po nim). Synchroniczne przechodzą w JavaScriptCore.

**Nie sprawdzone:** panel przeglądarki dalej odmawia nawigacji, więc nie widziałem mapy w przeglądarce. Nie sprawdzone są ponowne stawianie pinezek po pierwszym zapisie, widok startowy na 16 ofertach z koordynatami od koordynatora, asynchroniczne testy (`throttle`, `geocode`, limit czasu) i ładowanie kafelków Esri w samej apce. Przyczyny błędu 2 nie odtworzyłem na żywo: to diagnoza z kodu, a poprawki ją pokrywają.
