# FlatHunt — postęp

Następna sesja startuje od: `CLAUDE.md` + `docs/PLAN.md` + ten plik + `docs/CONVENTIONS.md` + `docs/DISCREPANCIES.md`, nie od historii czatu.

## Krok 0 zrobiony (6.12.2026)

Gałąź `step-0-docs`. Tylko dokumenty, bez kodu apki.

- Repo `dianalumen/FlatHunt` było puste (publiczne). Klon w `~/Documents/code/flathunt`. Lokalny `main` ma jeden commit z `.gitignore` (`config.js`, `.DS_Store`, `.claude/worktrees/`).
- Plan z dokumentu https://claude.ai/artifact/Qae2EUbAXDAJDATwMQ955Z poprawiony pod Kuchnię i zapisany jako `docs/SPEC.md`; plan sesji jako `docs/PLAN.md`.
- `docs/CONVENTIONS.md`: różnice względem HomeCafe (prefiksy `flat_`, `hunt.auth`, `hunt.*`, `flathunt-vN`, kanał `flat-<id>`, brak ról) i skrót wzorców. Szczegóły Kuchni w `homecafe/docs/CONVENTIONS.md`.
- `docs/DISCREPANCIES.md`: 10 otwartych punktów, w tym 2 do decyzji (D-01 dom w Kuchni, D-02 cena łącznie).
- Kuchnia i HomeCafe czytane tylko do odczytu, nic w nich nie zmieniono.

## Decyzje (6.12.2026)

1. **D-01** Wspólny projekt Supabase, oboje w jednym domu w Kuchni: TAK.
2. **D-02** Cena łącznie = czynsz najmu + opłaty administracyjne + komórka + parking (dwa ostatnie, gdy są w ofercie). Nowe kolumny `storage_fee`, `parking_fee`; suma w `totalPrice()`.
3. **D-04** Leaflet z CDN jsDelivr (1.9.4, przypięty, leniwie), bez kopii w repo.
4. **D-08** Redirect URLs, sekrety i Pages zrobione. Screenshot Doorway w `docs/reference/doorway.webp`.
5. D-03, D-05, D-06, D-07 przyjęte zgodnie z rekomendacją (bez sprzeciwu).

## Następny krok

Fala B, dwie sesje równolegle: krok 1 (Opus 5.5 · high) i krok 2 (Sonnet 5.5 · medium), prompty w `docs/PLAN.md`.
