# FlatHunt — postęp: krok 2 (szkielet PWA)

Gałąź `step-2-skeleton` (z `step-0-docs`), worktree `.claude/worktrees/step-2-skeleton`. Nie wypchnięta.

## Zrobione (6.12.2026)

- Mechanika z HomeCafe: `index.html`, `app.js`, `sw.js` (prefiks `flathunt-`, `CACHE = flathunt-v1`), `manifest.webmanifest` (`theme_color` `#FFFFFF`), `config.example.js`, `.github/workflows/pages.yml` (bez `demo.html`), `i18n/pl.js`, `js/{i18n,ui,state,backend,demo,gates}.js`, `js/shared/{router,nav,screen}.js`.
- Logowanie: tylko e-mail + hasło i reset hasła, `storageKey: "hunt.auth"`, klucze `localStorage` z prefiksem `hunt.`. Po logowaniu `current_household()` (RPC); brak domu → bramka „Dołącz do domu w Kuchni”.
- Nawigacja: czarna pływająca pigułka, aktywna pozycja w białej pigułce z podpisem, plakietka z liczbą nadchodzących prezentacji (`setBadge` w `js/shared/nav.js`, liczy `upcomingViewings()`).
- Ekrany: pusty plik na ekran w `js/views/` (`list`, `map`, `add`, `viewings`, `settings`), tablica tras w `js/views/routes.js`.
- Tokeny z SPEC → Design w `styles.css` (biel, `#F2F2F3`, `#111`, statusy pastelowe, promienie 24/16/pigułka, Inter 400/600, siatka 8 px, margines 20 px). Na końcu pliku puste sekcje `/* step 3..6 */` do dopisywania.
- Ikony: `tools/make_icons.py` rysuje biały domek na czerni (`python3 tools/make_icons.py`).
- Dane: `js/data/listings.js` (to samo API dla Supabase i `?demo`) i `js/data/demo-listings.js` (6 mieszkań + 2 miejsca). `tests/listings.html` testuje `totalPrice()` (D-02), mapowanie wierszy i demo.
- `?debug` pokazuje nakładkę z rozmiarem viewportu.

## API warstwy danych (`js/data/listings.js`)

`totalPrice(l)`, `upcomingViewings(list)`, `listListings()`, `getListing(id)`, `saveListing(patch)` (insert bez `id`, update z `id`), `setStatus(id, status, extra)`, `deleteListing(id)`, `listPlaces()`, `subscribe(onChange, tables?)`, plus `STATUSES`, `HIDDEN_BY_DEFAULT`, `fromRow`/`toRow`. W `?demo` zmiany żyją w pamięci (do przeładowania), `subscribe` działa lokalnie. `photoUrl` w demo jest `null` (karta pokazuje kafelek zastępczy).

## Zasady dla kroków 3, 4, 5

- Każdy pisze tylko swoje pliki w `js/views/` i swoje dane w `js/data/` (np. `questions.js` w kroku 4/6). Własne trasy dopisuje w `js/views/routes.js` w linii z komentarzem `// step N`; własne teksty na końcu `i18n/pl.js`, style na końcu `styles.css` pod `/* step N */`.
- Ekran = `{ tab?, mount(root, params), update?, unmount? }`; `tab: false` chowa pigułkę (szczegóły).
- `CACHE` w `sw.js` podbija się raz, przy scalaniu.

## Odchylenia i uwagi

- Kanał realtime to `flat-<household_id>-<losowy sufiks>`, bo supabase-js zwraca istniejący kanał o tej samej nazwie, a kilka ekranów subskrybuje niezależnie.
- Ekrany nie mają osobnych `modulepreload` (są w grafie importów `routes.js`), żeby kroki równoległe nie edytowały `index.html`.
- `muted` `#8A8A8E` z SPEC nie spełnia AA dla małego tekstu, więc dodany token `--muted-text` `#6B6B70`.

## Nie sprawdzone

Po stronie przeglądarki nic nie zostało jeszcze zweryfikowane: sesja nie mogła uruchomić lokalnego serwera. Do zrobienia: `?demo` przy 375 px (5 ekranów, nawigacja, plakietka), `tests/listings.html`, bramka logowania z prawdziwym `config.js`, `pages.yml` na GitHubie.
