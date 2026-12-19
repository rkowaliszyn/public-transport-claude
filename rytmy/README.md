# Rytmy i progresje

PWA dla gitarzysty: losujesz tonację, tryb, progresję i bicie, grasz z metronomem, zapisujesz to, co działa.
Spec: [`docs/SPEC.md`](docs/SPEC.md) (kopia dokumentu Claude). Vite + React + TypeScript, local-first (IndexedDB), sync do tego repo przez GitHub Contents API.

Adres po wdrożeniu: `https://rkowaliszyn.github.io/public-transport-claude/rytmy/`

## Uruchomienie

```bash
cd rytmy
npm ci
npm run dev        # http://localhost:5173/public-transport-claude/rytmy/
npm test           # testy logiki (teoria, bicia, scalanie, sync na fałszywym API GitHuba)
npm run build      # tsc + vite build -> dist/
VITE_BASE=/ npm run build && VITE_BASE=/ npx vite preview   # podgląd pod /
```

`base` w `vite.config.ts` to `/public-transport-claude/rytmy/` (GitHub Pages pod podkatalogiem). Zmiana nazwy repo lub przeniesienie do własnego repo: ustaw `VITE_BASE` (np. `/nowa-nazwa/`) oraz `VITE_DATA_REPO` / `VITE_DATA_DIR` (domyślnie `rkowaliszyn/public-transport-claude` i `rytmy/data`). Repo, gałąź i katalog z danymi można też zmienić w ⚙ bez przebudowy.

## Co jest w środku

| Ekran | Zakres |
|---|---|
| Graj | Tonacja+tryb (chip), progresja (tap w takt/akord, podział taktu 1/2/4), bicie 8/16, power chordy, Losuj z zamkami 🔒, sticky pasek metronomu (−/BPM/+/klik/play), podświetlanie taktu i uderzenia, tryb pełnoekranowy z Wake Lock |
| Historia | Wpis przy pierwszym play danego zestawu, ★ przenosi do Bazy, tap wczytuje do Graj |
| Baza | Zapisane (filtry, notatka, wniosek, ocena, wczytaj, usuń), Bloki (parser linii, ±1, „pierwszy akord na", Ćwicz blok, Wczytaj całość), Bicia (edytor 8/16, tekst, palm mute, „Użyj w Graj") |
| ⚙ | Motyw, tryby w losowaniu, dźwięk (5) i głośność metronomu, pełny ekran po ▶, panel oceny, repo/gałąź/katalog, token i status sync, eksport TSV/JSON |
| Ukryte | 5 tapnięć w tytuł: dziennik zdarzeń |

Klawiatura (i pedały Bluetooth): spacja play/stop, `R` losuj, ↑/↓ tempo ±1.

```
src/lib/        teoria (tryby, akordy, progresje, bloki), bicia, metronom (AudioContext), ULID, eksport
src/data/       typy, scalanie, klient GitHub, silnik sync, IndexedDB
src/state/      store (zustand), player (metronom ↔ UI), syncRunner (wsad: po zapisie, ukrycie, powrót, co 3 min)
src/ui/         ekrany i arkusze
test/           vitest
```

Dane w repo (katalog `rytmy/data/` domyślnie): `saved.json`, `blocks.json`, `strums.json`, `history/RRRR-MM.json`, `notes/<id>.md` — format wg spec. `degrees` w wpisie to liczba dla taktu z jednym akordem albo tablica dla taktu podzielonego (`[1,[6,4],4,1]`), `chords` analogicznie (`"F Dm"`).

## Token GitHub (sync)

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate.
2. Repository access: **Only select repositories** → to repo. Permissions: **Contents: Read and write**. Ustaw termin ważności.
3. Wklej token w ⚙ → Synchronizacja (raz na urządzenie). Trzymany tylko w `localStorage`, wysyłany wyłącznie w nagłówku `Authorization` do `api.github.com`.

Repo jest publiczne: każdy zapis, ocena i notatka są publiczne.

## Decyzje podjęte przy implementacji

Spec zostawia otwarte kwestie. Wybrałem tak (łatwo zmienić, daj znać):

- **Zakres**: zrobione v1 **i** v2 (sync, notatki MD, własne bloki i bicia), bo zamówienie brzmiało „wszystko". Poza zakresem zostają pozycje z „Później".
- **Techniki** i karta **„Zadanie, 10 minut"**: usunięte (nie ma ich w specyfikacji ekranów). Tryb wyzwania z timerem nie istnieje.
- **Tap tempo**: nie ma (spec: „Później").
- **Hosting**: to samo repo co aplikacja z rozkładami, podkatalog `/rytmy/`. Szczegóły i ryzyka niżej.
- **Pełny ekran po ▶**: domyślnie wyłączony (opcja w ⚙). Przycisk „Pełny ekran" przy progresji uruchamia granie.
- **Panel zapisu po Stop** pojawia się, gdy grałeś ≥ 5 s (żeby nie wyskakiwał po sprawdzeniu tempa). Można go wyłączyć w ⚙.
- **Ręczna edycja progresji zamyka ją 🔒**, żeby Losuj jej nie nadpisał. Zmiana liczby taktów lub unikalnych akordów w panelu losuje nową progresję, nawet gdy jest zamknięta.
- **„Ćwicz blok"/„Wczytaj całość"** zamykają progresję i od razu uruchamiają metronom. „Wróć do losowania" wraca do trybu generowanego.
- 👍 zapisuje wpis do Bazy od razu (panel zostaje otwarty na ewentualną notatkę); 👎 odrzuca i zamyka; „Zapisz" zapisuje bez oceny.
- Usunięcie wpisu usuwa też plik notatki z repo (tombstone zostaje w JSON).

## Wdrożenie i współistnienie z aplikacją „Kiedy wyjść?"

Repo ma już Pages z `app/` w korzeniu (`deploy.yml`). Rytmy jest budowany w tym samym workflow i trafia do artefaktu jako `app/rytmy/`:

- budowanie jest `continue-on-error`: awaria Rytmów **nie zatrzyma** wdrożenia rozkładów jazdy,
- `push` zmieniający tylko `rytmy/data/**` (zapisy z aplikacji) nie wywołuje wdrożenia (`paths-ignore`),
- service worker Rytmów ma węższy scope (`/public-transport-claude/rytmy/`) niż SW rozkładów (`/public-transport-claude/`). Sprawdzone w symulacji: oba działają obok siebie, offline ładuje się właściwa aplikacja. Przy pierwszej wizycie (zanim zarejestruje się SW Rytmów) wejście obsługuje jeszcze SW rozkładów, od drugiego otwarcia już własny.

Jeśli wolisz osobne repo (czystsza historia, zero ryzyka dla rozkładów): skopiuj `rytmy/` do nowego publicznego repo, ustaw `VITE_BASE=/<repo>/`, `VITE_DATA_DIR=data`, w Settings → Pages wybierz GitHub Actions i użyj `rytmy-ci.yml` rozszerzonego o deploy.

## Weryfikacja i czego nie sprawdzono

Sprawdzone: 31 testów jednostkowych (w tym sync dwóch urządzeń, 409, tombstony, notatki), przepływy end-to-end w Chromium na rozmiarze telefonu (losowanie, zamki, granie, podświetlanie, tryb pełnoekranowy, zapis, Baza, bloki, bicia, trwałość po reloadzie, offline z service workerem, symulacja Pages pod podkatalogiem), tempo metronomu na zegarze audio (120 BPM → 8 ćwierćnut w 4,2 s).

**Nie sprawdzone** (brak takiej możliwości w środowisku):
- sync z prawdziwym GitHubem (testy idą na fałszywym API; pierwszy prawdziwy sync zrób na świeżym tokenie i obejrzyj commity),
- brzmienie i odczuwalna zgodność podświetlania z dźwiękiem na realnym telefonie, w tym przełącznik silent na iOS,
- instalacja jako PWA na Androidzie/iOS, Wake Lock na urządzeniu.

## Starter

Pierwotny starter (artefakt „Rytmy i progresje", jednoplikowy, z silnikiem podkładu i rozpoznawaniem bicia z mikrofonu) został przepisany od zera, nie portowany. Rozpoznawanie z mikrofonu jest odłożone zgodnie ze specyfikacją; kod analizy (`detectStrums`/`foldStrums`) istnieje tylko w tamtym artefakcie.
