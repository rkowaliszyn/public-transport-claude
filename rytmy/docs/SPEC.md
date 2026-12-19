# Rytmy i progresje: spec UX i decyzje

> Kopia specyfikacji z dokumentu Claude (rev. 15, 2026-12-19): <https://claude.ai/artifact/9QMd5ckT8Qk2G9iVVXzaR3>.
> Status wdrożenia i odstępstwa: [`../README.md`](../README.md).

## Cel i kontekst

Aplikacja służy do szukania pomysłów muzycznych przez zabawę progresjami i biciem: losujesz zestaw, grasz go na gitarze do metronomu, zapisujesz to, co działa.

Pętla pracy: Losuj → graj z metronomem → stop → ocena i notatka → kolejny zestaw.

Użycie: telefon pionowo na stole lub kolanie (główne), laptop rzadziej. Ręce są na gitarze, więc ekran ma być czytelny z odległości ręki, a sterowanie pod kciukiem i ograniczone do minimum w trakcie grania.

Obecna wersja istniała jako artefakt [Rytmy i progresje](https://claude.ai/artifact/XVs82VgBh9NNtkPGgm7jKb) i zawierała pozostałości po wcześniejszym generatorze losowych pomysłów. Ten dokument opisuje docelowy UX i zatwierdzone decyzje.

## Zatwierdzone decyzje

Poniższe decyzje są ustalone i nie wymagają ponownego pytania.

| Obszar | Decyzja |
|---|---|
| Platforma | PWA, głównie telefon pionowo (stół, kolano), laptop drugorzędnie |
| Hosting | GitHub Pages z istniejącego publicznego repo |
| Stack | Vite + React |
| Dane | JSON dla danych, MD dla notatek, w tym samym publicznym repo (publiczność danych zaakceptowana) |
| Sync | Fine-grained token GitHub wklejany raz na urządzenie, commit przez GitHub API; maksymalna wygoda, bez ręcznego eksportu |
| Podkład audio | Brak. Tylko metronom |
| Metronom | Ćwierćnuty z akcentem na 1 |
| Podgląd podczas gry | Progresja idzie za metronomem: podświetla aktualny takt i uderzenie |
| Sterowanie | Sticky pasek metronomu z play/stop na dole ekranu, zawsze dostępny |
| Rozpoznawanie bicia z mikrofonu | Odłożone, poza pierwszą wersją |

## Architektura i dane

Aplikacja jest local-first: UI czyta i pisze do lokalnego magazynu, a synchronizacja z repo działa w tle, więc wszystko działa offline.

1. React (Vite) renderuje UI i trzyma stan w lokalnym magazynie urządzenia (IndexedDB).
2. Zmiany trafiają do kolejki sync.
3. Gdy jest sieć i token, aplikacja zapisuje pliki do repo przez GitHub Contents API (commit na głównej gałęzi).
4. Przy starcie i po powrocie do aplikacji pobiera zmiany z repo i scala je z lokalnymi.

### Układ plików w repo

```
data/
  history/2026-12.json     # historia grania, plik na miesiąc
  saved.json               # zapisane wpisy (Baza)
  blocks.json              # własne bloki akordów
  strums.json              # własne bicia
  notes/<id>.md            # notatka do zapisanego wpisu
```

### Schemat wpisu (saved.json, history/*.json)

```json
{
  "id": "01JFXYZ",
  "date": "2026-12-19",
  "key": "A",
  "mode": "eolska",
  "degrees": [1, 6, 4, 1],
  "chords": ["Am", "F", "Dm", "Am"],
  "strum": "D-du-udu",
  "bpm": 100,
  "rating": 1,
  "starred": true,
  "hasNote": true,
  "conclusion": "",
  "updatedAt": "2026-12-19T21:40:00Z",
  "deleted": false
}
```

Pola odpowiadają kolumnom z dotychczasowego „wiersza do bazy": data, tonacja, progresja w stopniach, akordy, bicie, tempo, charakter (notatka), ocena, wniosek. Notatka (charakter) żyje w `notes/<id>.md`: frontmatter powtarza tonację, tryb, akordy i tempo, żeby plik był czytelny na GitHubie, a treść to sama notatka. JSON jest źródłem prawdy dla pól strukturalnych.

### Scalanie i konflikty

- Telefon i laptop piszą do tych samych plików, więc każdy wpis ma `id` (ULID), a scalanie idzie po `id`.
- Konflikt tego samego wpisu: wygrywa nowszy `updatedAt`.
- Usunięcie to `deleted: true` (tombstone), nie fizyczne wycięcie z pliku.
- Zapis do GitHuba z `sha` poprzedniej wersji; przy odpowiedzi 409 aplikacja pobiera plik, scala i ponawia.
- Sync jest wsadowy (po zapisie, po wyjściu z aplikacji, co kilka minut), nie przy każdym losowaniu, żeby nie tworzyć setek commitów.

### Token GitHub

Fine-grained token ograniczony do jednego repo z uprawnieniem Contents: read and write i z terminem ważności. Trzymany tylko w `localStorage` urządzenia, wklejany w ⚙ raz na urządzenie. Nigdy w repo, w URL ani w logach.

## Nawigacja i ekrany

Aplikacja ma trzy ekrany w dolnej nawigacji zamiast jednej długiej strony, a ustawienia chowają się pod ikoną ⚙ w nagłówku.

| Ekran | Zawartość | Kiedy |
|---|---|---|
| Graj | Tonacja i tryb, progresja, bicie, tempo, Losuj z zamkami, sticky pasek metronomu, tryb grania | W trakcie grania z gitarą |
| Historia | Automatyczna lista tego, co było grane, z gwiazdką do przeniesienia do Bazy | Gdy coś się spodobało, a nie zostało zapisane |
| Baza | Zapisane wpisy z filtrami, własne bloki, własne bicia | Przegląd i powrót do dobrych pomysłów |
| ⚙ | Tryby w losowaniu, dźwięk i głośność metronomu, token i status sync, ciemny motyw, eksport | Rzadko |

Dolna nawigacja leży pod sticky paskiem metronomu i znika w trybie grania.

## Ekran Graj i sticky pasek metronomu

Ekran Graj pokazuje tylko to, czego potrzebujesz przy graniu, a play/stop i tempo są zawsze pod kciukiem na dole.

```
+--------------------------+
| A eolska  v          [⚙] |  chip: tonacja + tryb
|                    [🔒] |
|  Am  |  F   |  Dm  |  Am |  takty, grany podświetlony
|                    [🔒] |
|  v  .  v  ^  .  ^  v  ^  |  bicie, grane uderzenie
|                    [🔒] |
|  Power chordy: A5 F5 D5 A5|
|                          |
|     [    Losuj    ]       |
+--------------------------+
|  [-]  100 BPM  [+]  [>]  |  sticky pasek metronomu
+--------------------------+
|  Graj | Historia | Baza  |  dolna nawigacja
+--------------------------+
```

- **Tonacja i tryb** to jeden chip. Tap otwiera panel: transpozycja na dźwięk, ±1 półton, wybór trybu. Zmiana trybu losuje nową progresję, chyba że progresja jest zamknięta.
- **Zamki** są przy tonacji z trybem, progresji i biciu. Losuj zmienia tylko odblokowane sekcje. Zastępują osobne przyciski ↻ przy każdej sekcji. Tempo nie jest losowane.
- **Progresja**: takty w wierszu, tap w takt lub uderzenie otwiera wybór akordu z listy akordów tonacji (bez pisania). Liczba unikalnych akordów i taktów wybierana w panelu progresji. Linia z power chordami zostaje pod progresją.
- **Bicie**: siatka 8 uderzeń (1 & 2 & 3 & 4 &), strzałka w dół, w górę, pauza, akcent. Wybór z listy gotowych bić lub losowo.
- **Sticky pasek**: wysokość min. 56 px, `safe-area-inset-bottom`, kolejno `−`, wartość BPM, `+`, play/stop. Tap w wartość BPM otwiera klawiaturę numeryczną. Przytrzymanie `−` lub `+` przyspiesza zmianę. Pasek nie przewija się z treścią.
- **Metronom**: ćwierćnuty, akcent na 1. W ⚙ zostaje wybór dźwięku (np. drewno jak clave) i głośność. Wybór wzoru znika.
- **Podświetlanie**: podczas gry aktywny jest podświetlony takt w progresji i aktualne uderzenie w siatce bicia (1 & 2 & 3 & 4 &), także na „&", choć metronom tyka tylko ćwierćnuty.
- **Klawiatura (laptop)**: spacja to play/stop, `R` to Losuj, strzałki góra/dół zmieniają tempo o 1 BPM. Te same klawisze wysyłają pedały Bluetooth do przewracania stron.

## Tryb grania (pełny ekran)

Tryb grania zamienia ekran w tablicę czytelną z odległości ręki, gdy telefon leży na stole lub kolanie.

- Włączany przyciskiem „Pełny ekran" przy progresji. Automatyczne wejście po play to opcja w ⚙, domyślnie wyłączona.
- Aktualny akord zajmuje min. 30% wysokości ekranu, obok mniejszy następny akord.
- Licznik uderzenia 1–4 jako cztery duże kropki, numer taktu (np. 3/4).
- Pasek bicia z podświetlonym aktualnym uderzeniem na dole.
- Jedyny element sterujący to duży stop. Dolna nawigacja, zamki i Losuj są ukryte.
- Wake Lock: ekran nie gaśnie, dopóki tryb jest aktywny. Działa w pionie i w poziomie, domyślnie ciemny motyw.
- Stop kończy odtwarzanie i od razu otwiera panel zapisu.

## Zapis po graniu i historia

Zapis ma kosztować jedno tapnięcie, a nic, co zagrałeś, nie ginie, nawet bez zapisu.

- **Panel zapisu** wysuwa się po stopie jako bottom sheet: 👍, 👎, pole notatki i przycisk Zapisz. Notatkę dyktujesz wbudowaną klawiaturą systemową (bez własnej implementacji rozpoznawania mowy).
- 👍 od razu zapisuje wpis do Bazy (`starred: true`, `rating: 1`). 👎 oznacza wpis w Historii jako odrzucony. Zamknięcie panelu bez wyboru nic nie zapisuje do Bazy.
- **Historia** dodaje wpis przy pierwszym play danego zestawu, nie przy każdym losowaniu, żeby nie zbierać śmieci z przeklikiwania. Gwiazdka przy wpisie przenosi go do Bazy.
- Pole `conclusion` (wniosek: co zadziałało, co nie) edytujesz w szczegółach wpisu w Bazie, nie w panelu zapisu.

## Baza, własne bloki i własne bicia

Baza to jeden ekran z trzema segmentami: Zapisane, Bloki, Bicia.

- **Zapisane**: lista z filtrami (tonacja, tryb, ocena). Szczegóły wpisu: notatka, wniosek, edycja, usunięcie. Przycisk „Wczytaj do Graj" przywraca tonację, tryb, progresję, bicie i tempo.
- **Bloki**: jedna linia to jeden takt. Dwa akordy w linii dzielą takt na pół (np. `Em A`), dopisek `x2` powtarza takt. Transpozycja ±1 i „pierwszy akord na". Przyciski: „Ćwicz blok" (ładuje blok do Graj i uruchamia metronom z podświetlaniem), „Wczytaj całość" (wszystkie bloki jako jedna długa progresja), „Progresję z losowania do nowego bloku".
- **Bicia**: siatka 8 lub 16 uderzeń (pauza, dół z akcentem, dół, góra) z opcją palm mute oraz edycją tekstem, np. `D - d u - u d u`. Przycisk „Użyj w Graj". Bez odsłuchu, bo aplikacja nie gra akordów.
- Rozpoznawanie bicia z mikrofonu i wczytywanie nagrań z pliku nie wchodzą do pierwszej wersji.

## Co wywalić lub schować

Z obecnej wersji znika wszystko, co dotyczy podkładu audio i pozostałości po generatorze losowych pomysłów.

| Element obecnej wersji | Co z nim | Powód |
|---|---|---|
| Odtwórz podkład, tercja w podkładzie, wycisz akordy | Usunąć wraz z silnikiem audio akordów | Brak podkładu, zostaje tylko metronom |
| Posłuchaj (bicie), Zagraj blok jako audio, Zagraj całość | Usunąć lub zamienić na Ćwicz/Wczytaj do Graj | Nie ma czego odtwarzać poza metronomem |
| Wzorzec metronomu (lista) | Usunąć | Jeden wzorzec: ćwierćnuty z akcentem na 1 |
| Osobna sekcja Metronom | Przenieść dźwięk i głośność do ⚙, przełącznik do sticky paska | Mniej miejsca na ekranie Graj |
| Przyciski ↻ przy każdej sekcji | Zastąpić zamkami i jednym przyciskiem Losuj | Szybsze losowanie z kontrolą |
| Sekcja Ustawienia z trybami w losowaniu | Przenieść do ⚙ | Rzadko używane |
| Notatka do zadania, Zapis, lista Zapisane | Zastąpić panelem zapisu, Historią i Bazą | Jedno tapnięcie zamiast formularza |
| Wiersz do bazy, Kopiuj wiersz | Zastąpić plikami JSON w repo (eksport TSV opcjonalnie w ⚙) | Dane żyją w repo |
| Dziennik zdarzeń | Schować za 5 tapnięciami w tytuł | Narzędzie debugowania, nie UX |
| Rozpoznawanie bicia z mikrofonu | Odłożyć | Decyzja: poza pierwszą wersją |

## Wymagania PWA i pułapki

Największe ryzyko to stabilność metronomu na telefonie i działanie na GitHub Pages pod podkatalogiem repo.

- **Metronom**: harmonogram oparty na zegarze `AudioContext` (lookahead scheduler), nie na `setInterval`. Podświetlanie taktów i uderzeń synchronizowane z czasami zaplanowanych dźwięków.
- **iOS**: `AudioContext` startuje dopiero po tapnięciu (play). WebAudio jest wyciszane przełącznikiem silent; obejście: krótki cichy element `<audio>` uruchomiony przy pierwszym play. Przy pierwszym uruchomieniu poinformować o przełączniku.
- **GitHub Pages**: Vite `base` ustawione na nazwę repo, `start_url` i `scope` w manifeście względne do niej. Bez tego instalacja PWA i service worker nie zadziałają.
- **Manifest**: `display: standalone`, `short_name`, ikony 192 i 512 px oraz maskable, `theme_color` i `background_color` zgodne z ciemnym motywem.
- **Service worker** (vite-plugin-pwa): precache powłoki aplikacji, pełna praca offline, aktualizacja z komunikatem „odśwież".
- **Wake Lock API** w trybie grania.
- **Dotyk**: cele min. 48 px, `safe-area-inset-bottom` dla sticky paska i nawigacji, brak hover jako jedynej wskazówki.
- **Motyw**: ciemny domyślnie, przełącznik w ⚙, wysoki kontrast akordu aktualnego.
- **Dane lokalne**: `navigator.storage.persist()` przy starcie. Safari może czyścić dane stron nieużywanych przez 7 dni; zainstalowana PWA tego nie dotyczy, a repo jest kopią zapasową.
- **Publiczne repo**: każdy zapis, ocena i notatka są publiczne. To zaakceptowana decyzja, więc w notatkach nie trzymać danych osobowych.

## Zakres v1 / v2 i otwarte kwestie

Zakres pierwszej wersji nie został zatwierdzony. Propozycja poniżej ma najpierw dostarczyć ekran, którego używasz z gitarą, a sync dopiero po nim.

| Etap | Zakres (propozycja) |
|---|---|
| v1 | Graj z zamkami i Losuj, sticky pasek metronomu, podświetlanie taktu i uderzenia, tryb grania, panel zapisu, Historia i Baza w lokalnym magazynie, PWA offline |
| v2 | Sync z GitHubem (token, kolejka, scalanie), notatki w MD, własne bloki i własne bicia |
| Później | Tap tempo, tryb wyzwania z timerem, rozpoznawanie bicia z mikrofonu |

### Otwarte kwestie

- [ ] Zakres v1 vs v2: zatwierdzić propozycję lub przesunąć sync do v1.
- [ ] Pole „Techniki" (np. „weź progresję i rozbij ją na 3 lub 4 takty"): usunąć czy zachować jako listę wskazówek w Bazie.
- [ ] Karta „Zadanie, 10 minut": usunąć czy zrobić z niej opcjonalny tryb wyzwania z timerem.
- [ ] Tap tempo na sticky pasku: tak czy nie.
- [ ] Nazwa repo i ścieżka GitHub Pages (potrzebne do `base` i manifestu).
- [ ] Czy tryb grania ma włączać się automatycznie po play (propozycja: nie).
