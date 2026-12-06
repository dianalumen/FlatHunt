# FlatHunt — postęp

Następna sesja startuje od: `CLAUDE.md` + `docs/PLAN.md` + ten plik + `docs/CONVENTIONS.md` + `docs/DISCREPANCIES.md`, nie od historii czatu.

## Krok 0 zrobiony (6.12.2026)

Gałąź `step-0-docs`. Tylko dokumenty, bez kodu apki.

- Repo `dianalumen/FlatHunt` było puste (publiczne). Klon w `~/Documents/code/flathunt`. Lokalny `main` ma jeden commit z `.gitignore` (`config.js`, `.DS_Store`, `.claude/worktrees/`).
- Plan z dokumentu https://claude.ai/artifact/Qae2EUbAXDAJDATwMQ955Z poprawiony pod Kuchnię i zapisany jako `docs/SPEC.md`; plan sesji jako `docs/PLAN.md`.
- `docs/CONVENTIONS.md`: różnice względem HomeCafe (prefiksy `flat_`, `hunt.auth`, `hunt.*`, `flathunt-vN`, kanał `flat-<id>`, brak ról) i skrót wzorców. Szczegóły Kuchni w `homecafe/docs/CONVENTIONS.md`.
- `docs/DISCREPANCIES.md`: 10 otwartych punktów, w tym 2 do decyzji (D-01 dom w Kuchni, D-02 cena łącznie).
- Kuchnia i HomeCafe czytane tylko do odczytu, nic w nich nie zmieniono.

## Czeka na Ciebie (⏸)

1. Decyzje D-01 i D-02, „ok” albo zmiany dla D-03 do D-07.
2. Akcje z D-08: Redirect URLs w Supabase, sekrety w repo, źródło Pages, screenshot Doorway.

## Następny krok

Fala B, dwie sesje równolegle: krok 1 (Opus 5.5 · high) i krok 2 (Sonnet 5.5 · medium), prompty w `docs/PLAN.md`.
