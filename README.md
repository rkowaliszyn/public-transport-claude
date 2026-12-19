# Kiedy wyjść? (public-transport)

Offline-first PWA: pokazuje, za ile minut wyjść na autobus lub pociąg. Czyste HTML/CSS/JS, bez builda.

- `mockups/` — statyczne makiety ekranów (historia projektu).
- `rytmy/` — druga aplikacja: „Rytmy i progresje” (PWA dla gitarzysty, Vite + React), wdrażana pod `/rytmy/`. Opis, spec i decyzje: `rytmy/README.md`, `rytmy/docs/SPEC.md`.
- `app/` — aplikacja (źródło prawdy to to repo; GitLab `sandbox` nie jest już używany). Kontekst i status migracji: `docs/PROJECT-CONTEXT.md`.

## Uruchomienie
- Lokalnie: otwórz `app/index.html` (działa z `file://`, bez service workera).
- Testy czasu: `index.html?now=07:41&day=weekday`.
- Offline/instalacja: wdróż `app/` na HTTPS (GitHub Pages), otwórz w Chrome na Androidzie → „Zainstaluj aplikację”.

## Aktualizacja rozkładu
- **Główna:** podmień `app/data/schedule.js`, push. Telefon pobierze nową wersję przy następnym otwarciu z internetem.
- **Awaryjna:** zakładka „Rozkłady” → plik lub wklejony JSON (ten sam obiekt co w `schedule.js`, z cudzysłowami przy kluczach).

Format odjazdu: `["08:01", "131,911*", "Brucknera"]` pod `places.<id>.deps.<weekday|saturday|sunday>`.
Identyfikatory miejsc: `mpk-psie-pole`, `pkp-psie-pole`, `mpk-jp2`, `pkp-szczepin`.
Zmieniając `app/data/schedule.js` lub pliki aplikacji, podbij `CACHE` w `app/sw.js` tylko gdy zmieniasz listę plików.

## Generowanie rozkładów z GTFS
- Pociągi (KD + PolRegio, bez Intercity): `node tools/gen-trains.js <folder GTFS z mkuran.pl/gtfs/polish_trains.zip>`
- MPK: `node tools/gen-mpk.js <starszy folder GTFS> <nowszy folder GTFS>` (pliki z opendata.cui.wroclaw.pl, zbiór „Rozkład jazdy transportu publicznego”)
- Oba skrypty przepisują odpowiednie miejsca w `app/data/schedule.js`. Feedy MPK obejmują ok. 2 tygodnie, więc trzeba je odświeżać.

## Publikacja (publiczne repo + GitHub Pages)
1. Skopiuj zawartość `apps/public-transport/` (bez `mockups/`, jeśli nie chcesz) do korzenia nowego publicznego repo, gałąź `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. `.github/workflows/deploy.yml` wdraża `app/` przy każdym pushu i codziennie sam odświeża rozkłady (`tools/update.js`), commitując zmiany w `app/data`.
4. Na telefonie: otwórz adres Pages w Chrome → „Zainstaluj aplikację”.
