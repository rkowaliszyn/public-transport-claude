# Handoff techniczny: „Kiedy wyjść?” (public-transport)

Stan na 2026-12-02. Ten folder w `sandbox` jest **blueprintem**. Działająca kopia jest w publicznym repo
`rkowaliszyn/public-transport-claude` (GitHub Pages: https://rkowaliszyn.github.io/public-transport-claude/).
Zmiany robimy tutaj, potem kopiujemy do publicznego repo (patrz „Synchronizacja”).

## Cel
Offline-first PWA na Androida: o poranku/po pracy pokazuje **za ile minut wyjść** na autobus/tramwaj/pociąg.
Główna liczba to czas do wyjścia, nie godzina odjazdu. Wyjście = odjazd − dojście − zapas.

## Układ folderu
- `app/` — aplikacja (czysty HTML/CSS/JS, bez builda): `index.html`, `app.js`, `style.css`, `sw.js`,
  `manifest.webmanifest`, `icon.svg`, `data/schedule.js`.
- `tools/` — generatory rozkładów (Node 18+, bez zależności): `update.js` (całość), `gen-mpk.js`, `gen-trains.js`.
- `.github/workflows/deploy.yml` — codzienne odświeżanie danych + wdrożenie na Pages (działa dopiero w korzeniu publicznego repo).
- `mockups/` — statyczne makiety z fazy projektowej (historia; nie trafiają do publicznego repo).
- `README.md` — uruchomienie i aktualizacja; ten plik — szczegóły techniczne.

## Aplikacja (`app/app.js`)
- Jedna strona z routerem po hashu: `#/` (kierunek), `#/mode/<dir>`, `#/plan/<dir>/<mode>`, `#/settings/<dir>`, `#/data`.
  `dir` = `work` (do biura) | `home` (do domu); `mode` = `train` | `bus` | `both`. UI renderowane przez `innerHTML`
  (dane z importu przechodzą przez `esc()`).
- Stałe na górze pliku: `PLACES` (4 miejsca, domyślne czasy dojścia pieszo/rowerem, `bike: null` = rower niedostępny),
  `BUF` (zapas per kierunek i sposób), `MODES`, `ICON`.
- Domyślne czasy (min): MPK Psie Pole 7/4, PKP Psie Pole 13/7, MPK Jana Pawła II 7/—, PKP Szczepin 23/9;
  zapas 4 (pieszo) i 5 (rowerem) w obu kierunkach.
- Ustawienia użytkownika: `localStorage` klucz `pt.settings` (`<miejsce>.<walk|bike>`, `buf.<dir>.<walk|bike>`), `pt.how`,
  `pt.last`, `pt.schedule` (ręcznie wczytany rozkład). Wszystkie odczyty/zapisy opakowane w try/catch.
  Zmiana „tylko na ten raz” (`ov`) żyje w pamięci i resetuje się przy zmianie trasy.
- `computeRows(dir, mode)`: dla miejsc danego kierunku i trybu bierze odjazdy na dziś, liczy `go = odjazd − dojście − zapas`,
  odrzuca `go < teraz`, sortuje po `go`. Pierwszy wiersz = hero, reszta = lista (max 24).
- Rozkład na datę: `depsFor(place, dayType, date)` — najpierw `periods` (`from`, `to`, `skip[]`, `deps`), potem `deps`.
  `dayType`: `weekday|saturday|sunday` (święta nieobsługiwane poza tym, co zakodują okresy). Gdy `place.validTo < dziś` →
  komunikat „rozkład wygasł”.
- Ulubione: `place.favorites` (np. `["12","13"]`) → ★ i żółta odznaka.
- Odświeżanie ekranu planu co 15 s.
- Parametry testowe w query (działają też z `file://`): `index.html?now=07:41&date=2026-12-02&day=weekday#/plan/work/bus`.
- Ekran „Rozkłady”: wczytanie pliku lub wklejka JSON → `validate()` → `pt.schedule` (pierwszeństwo przed wbudowanym);
  „Wróć do wbudowanego” kasuje nadpisanie. Format importu = obiekt `SCHEDULE` jako czysty JSON (cudzysłowy przy kluczach).

## Format danych (`app/data/schedule.js`)
`window.SCHEDULE = { meta, places }`. Odjazd: `["HH:MM", "linie,po,przecinku", "przez"]`.
`places.<id> = { name, kind: "bus"|"train", favorites?, validTo?, deps?: {weekday|saturday|sunday: [...]}, periods?: [{from,to,skip?,deps}] }`.
Id miejsc: `mpk-psie-pole`, `pkp-psie-pole`, `mpk-jp2`, `pkp-szczepin`.
Plik jest ładowany tagiem `<script>` (nie `fetch`), bo Chrome blokuje `fetch` JSON z `file://`.
Pliku nie edytujemy ręcznie — generują go skrypty z `tools/`.

## Reguły doboru odjazdów (to są decyzje użytkownika, nie wynikają z GTFS)
- **MPK Psie Pole** (`gen-mpk.js`): przystanek o nazwie dokładnie `Psie Pole`; tylko linie z tablicy na lodówce
  (111, 121, 128, 131, 911, 914, 924, 961, D); kurs musi jechać dalej przez przystanek `KROMERA` lub `Brücknera`
  (uwaga: w GTFS nazwa ma „ü”); pole „przez”: 128/914/924 → `Kromera`, reszta → `Brucknera` (użytkownik idzie 9→7 min
  do jednego z tych przystanków); pomijamy zjazdy do zajezdni (`trip_headsign` zaczyna się od „Zajezdnia”);
  jednoczesne odjazdy tej samej trasy są łączone („131,911”). Zgodność z tablicą użytkownika: 60 z 62 wierszy
  (2 różnice dot. linii 914 o 09:39/09:54 — wygląda na pomyłkę w przepisanej tablicy). Gwiazdka przy `911*` z tablicy
  została pominięta (jej znaczenia nie znamy).
- **MPK Jana Pawła II** (do domu): przystanki `PL. JANA PAWŁA II 01..09`, kursy jadące dalej do `PL. GRUNWALDZKI`
  (tramwaje 10, 12, 13 + rzadko autobusy 240, 253); ★ dla 12 i 13; „przez” = `→ <kierunek>`.
- **Pociągi** (`gen-trains.js`): tylko Koleje Dolnośląskie (`KD`) i PolRegio (`PR`, czyli REGIO); **bez Intercity**.
  Kursy zatrzymujące się na `Wrocław Psie Pole` (stop_id 59246) i `Wrocław Szczepin` (264901); odjazd ze Szczepina →
  miejsce `pkp-szczepin`, z Psiego Pola → `pkp-psie-pole`. „przez” = `→ <kierunek>` (numeru peronu GTFS nie podaje).
- ~~Tylko dni robocze~~ — ZMIENIONE 2026-12-19 (decyzja użytkownika): aplikacja obsługuje wszystkie dni (robocze, soboty, niedziele); zob. `docs/PROJECT-CONTEXT.md`. Dzień bez rozkładu → komunikat „brak rozkładu”.

## Źródła danych
- **MPK Wrocław (GTFS):** portal https://opendata.cui.wroclaw.pl, zbiór „Rozkład jazdy transportu publicznego”.
  Lista plików przez API: `https://api.open-data.cui.wroclaw.pl/od2-files/` (JSON: `nazwa_pliku_bez_rozszerzenia`,
  `typ_pliku`, `download_url`). Pliki `OtwartyWroclaw_rozklad_jazdy_GTFS_DDMMRRRR.zip`; data w nazwie = początek ważności;
  jeden plik obejmuje ok. 2 tygodni, publikowane z wyprzedzeniem (np. 05.12 już 02.12). Stare adresy
  `wroclaw.pl/open-data/...` zwracają 403, `www.um.wroc.pl` nie odpowiada — nie używać.
- **Pociągi (GTFS):** https://mkuran.pl/gtfs/polish_trains.zip (licencje PKP PLK / Koleje Mazowieckie). Feed obejmuje
  zwykle do końca bieżącego miesiąca; ma tylko `calendar_dates.txt` (kursy po konkretnych datach).
  Rozkład zmienia się w grudniu (14.12.2026), stąd `periods` w danych.
- Skrypty łączą dwa pliki MPK (nowszy nadpisuje starszy w dniach wspólnych) i grupują dni robocze o identycznym
  rozkładzie w okresy.

## Odświeżanie rozkładów
- Lokalnie: `node tools/update.js` (pobiera listę, dwa najnowsze obowiązujące pliki MPK i pociągi; potrzebny `unzip`
  albo PowerShell na Windows) → przepisuje `app/data/schedule.js`.
- Ręcznie z własnych folderów GTFS: `node tools/gen-trains.js <folder>` oraz `node tools/gen-mpk.js <starszy> <nowszy>`.
- W publicznym repo robi to workflow `deploy.yml` (codziennie ~04:17 PL + push + ręcznie): `update.js` → commit
  `app/data` jeśli są zmiany → wdrożenie `app/` na Pages.
- Dane wygasają: MPK do 20.12.2026, pociągi do 31.12.2026 — bez działającego workflow aplikacja pokaże „rozkład wygasł”.

## PWA / offline
- `sw.js`: precache powłoki + strategia **network-first z fallbackiem do cache** (online zawsze świeże pliki i rozkład,
  offline działa z cache). Rejestracja tylko na `http(s)`; na `file://` brak service workera, ale aplikacja działa.
- Manifest: `display: standalone`, ikona tylko SVG. Instalacja na Androidzie (Chrome → „Install”) potwierdzona
  przez użytkownika — działa, offline też.

## Publikacja i synchronizacja z publicznym repo
- Publiczne repo: `rkowaliszyn/public-transport-claude`, gałąź `main`. Korzeń repo = zawartość tego folderu
  **bez `mockups/` i bez `HANDOFF.md`** (opcjonalnie). Pages → Source: **GitHub Actions** (włączone).
- Lokalna kopia robocza: `C:\Projects\public-transport-claude` (remote `origin` skonfigurowany).
- Po zmianach w blueprincie: skopiować `app/`, `tools/`, `.github/`, `README.md` do kopii, tam commit i push.
  Przy zmianie `app/` nie trzeba podbijać cache (network-first).
- UWAGA kontowa: w tej maszynie `gh`/git są zalogowane na konto służbowe (`krawczyszynr_CSL`, e-mail
  `…@computershare.com`). Do publicznego repo commitujemy z `user.name=rkowaliszyn`,
  `user.email=191608978+rkowaliszyn@users.noreply.github.com`, a push robi użytkownik (VS Code) na koncie
  osobistym. Błąd „GitHub repository already exists” przy „Publish Branch” = trzeba użyć zwykłego `git push -u origin main`.

## Testowanie (bez przeglądarki)
Logikę widoków sprawdzaliśmy w Node z atrapą DOM (`vm`, stuby `document/location/localStorage`) dla adresów
planu, danych i ustawień z parametrami `now/date/day`. To nie jest zapisane w repo — wydzielić do `tools/` lub
testów, jeśli ma zostać. Przeglądarkowo: `app/index.html` (F12 → tryb urządzenia mobilnego), albo Pages.

## Znane ograniczenia / do zrobienia
- Brak ikon PNG 192/512 (na razie tylko SVG; jeśli Chrome kiedyś zaoferuje tylko „skrót”, dorobić).
- Brak numeru peronu przy pociągach (GTFS nie podaje); tramwaje mają ikonę 🚌 zamiast 🚋.
- Dni wolne od pracy w tygodniu poza okresami z danych (np. święta MPK) nie są rozpoznawane.
- Lista odjazdów obcięta do 24 pozycji; po ostatnim odjeździe w dniu komunikat „brak kolejnych odjazdów”.
- Import ręczny przyjmuje tylko czysty JSON (nie surowy `schedule.js`).
- Ekran ustawień zapisuje od razu; przycisk „Zapisz” z makiet został pominięty (jest „Przywróć domyślne”).
- Brak testów automatycznych; workflow nie był sprawdzony poza jednym udanym uruchomieniem w Actions.
- Pierwotny harmonogram: kierunek „do biura” rano (08:01–10:57 w tablicy użytkownika), „do domu” po południu —
  oba pokryte pełnodniowymi danymi z GTFS.
