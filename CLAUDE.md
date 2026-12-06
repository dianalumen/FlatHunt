# FlatHunt

PWA dla dwóch osób do szukania mieszkania na wynajem: lista ofert ze statusami, prezentacje, mapa, kryteria OK / nie / ? i tryb oglądania. Stack i proces jak w Kuchni i HomeCafe: vanilla JS bez bundlera, Supabase (projekt Kuchni, tabele `flat_*`), GitHub Pages.

## Zanim zaczniesz

Czytaj w tej kolejności, nie polegaj na historii czatu:

1. `docs/PLAN.md`: sesje, modele, fale równoległe, zasady i prompty startowe.
2. `docs/PROGRESS.md` (+ `docs/PROGRESS-<krok>.md`): co zrobione, co dalej, otwarte pytania.
3. `docs/CONVENTIONS.md`: konwencje kodu, SQL, deployu; różnice względem HomeCafe.
4. `docs/DISCREPANCIES.md`: decyzje i otwarte rozbieżności.
5. `docs/SPEC.md`: pełna specyfikacja (model danych, ekrany, kryteria, design).

## Zasady, których nie łamiemy

- Kuchnia (`~/Documents/code/kitchen`) i HomeCafe (`~/Documents/code/homecafe`) tylko do odczytu. Tabel Kuchni nie zmieniamy; w bazie tylko obiekty `flat_*`.
- Bez npm, bundlera i TypeScriptu. Żadnych tekstów UI na sztywno (`i18n/pl.js`). Każdy tekst z bazy przez `esc()`.
- Do frontendu i repo trafia tylko publiczny anon key. Klucze API (ORS, Google) tylko w sekretach Supabase Edge Functions.
- Każdy krok to gałąź `step-<n>-<nazwa>` i PR do `main`; merge to deploy. Każdy PR aktualizuje `?demo`.
- Testuje inny model niż ten, który budował; sesja testowa tylko raportuje.
- Budżet kontekstu 30%: przed jego końcem notatka do `docs/PROGRESS-<krok>.md`, commit, stop.
- Najpierw pokaż plan zmian, potem koduj.
- Kod, SQL, komentarze i commity po angielsku; `docs/` i UI po polsku.

## Uruchamianie

```bash
python3 -m http.server 8000
```

Potem `http://localhost:8000/?demo` (bez configu) albo `/` z `config.js` skopiowanym z `config.example.js`.
