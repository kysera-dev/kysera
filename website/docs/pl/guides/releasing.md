---
title: "Wydawanie Kysera"
description: "Przygotuj otagowaną paczkę wydania Kysera, wymagaj przejścia CI oraz zweryfikuj rejestr i GitHub Release za pomocą Xec."
slug: "/pl/docs/guides/releasing"
locale: "pl"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Wydawanie Kysera {#releasing-kysera}

Kysera publikuje swoje biblioteki oraz `@kysera/cli` jednocześnie. Jedna wersja,
jeden commit i jeden zestaw archiwów identyfikują wydanie. Zachowaj te
archiwa do momentu, aż Xec potwierdzi zarówno rejestr, jak i GitHub.

## Wymagania wstępne {#private-registry-release}

Pracuj na czystej kopii roboczej gałęzi `main` z pełną historią Git, Node.js
22.18 lub nowszym, wersją pnpm przypiętą w `package.json`, npm oraz `tar`.
Sprawdź, czy `origin` wskazuje na repozytorium Kysera oraz czy masz uprawnienia
do wypychania gałęzi i tagów. Uwierzytelnij `gh` z uprawnieniami do odczytu
uruchomień workflow i tworzenia wydań.

Ustaw zmienną `VERSION` na stabilną wersję w formacie `MAJOR.MINOR.PATCH` bez
prefiksu `v`. Do publikacji używaj lokalnego kontrolera Omnitron, poza
CI. [Instalacja pakietów](/pl/docs/getting-started#prerequisites) i
weryfikacja rejestru korzystają z dostępu publicznego.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Sprawdź wykaz wszystkich 13 bibliotek oraz CLI. Przejrzyj wynik każdego
polecenia z `--dry-run` przed użyciem `--yes`. Podgląd weryfikuje jedynie lokalny plan.
Nie wprowadza żadnych zmian i nie może potwierdzić zdalnych tagów, stanu CI,
zawartości rejestru ani GitHub Release.

## Wydanie ze zdalnymi zmianami w Git {#release-with-remote-git-changes}

**1. Przygotuj wydanie lokalnie.** Przed rozpoczęciem zatwierdź (commit)
planowane zmiany i notatki o wydaniu. Xec zatwierdza zmiany wersji, weryfikuje czystość
migawek i tworzy lokalny tag wydania po pomyślnej weryfikacji archiwów.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Sprawdź commit, tag `v$VERSION` oraz plik `release.json` w katalogu
`.release-artifacts/<version>/<commit>/`. Wykonaj kopię zapasową tego katalogu wraz
z archiwami. Utrzymuj katalog roboczy w czystym stanie i na commicie wydania.

**2. Wypchnij zweryfikowany commit i tag.** Pozostań na gałęzi `main`. Xec wypycha
gałąź oraz wybrany tag do `origin` w sposób atomowy. Ten krok nie publikuje
ani pakietów, ani GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Poczekaj, aż najnowsze uruchomienie `push` workflow `.github/workflows/ci.yml` na gałęzi `main`
dla tego dokładnego commita zakończy się powodzeniem. Sprawdzenie pull requesta, build tagu lub
udane uruchomienie na innym commicie nie spełnia tego wymogu.

**3. Opublikuj i zweryfikuj oba miejsca docelowe.** Użyj oryginalnej kopii roboczej
oraz zapisanych archiwów.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Sprawdź końcowy JSON pod kątem zweryfikowanej wersji i commita, oczekiwanej
liczby pakietów, pola `sources` zawierającego `registry` i `github` oraz adresu
URL GitHub Release. Samo pomyślne wypchnięcie tagu pozostawia wydanie
niedokończone.

## Granice etapów wydania {#release-boundaries}

- **Przygotowanie.** Współdzielone polecenie `workspaceRelease` aktualizuje wersje
  publicznych pakietów i finalizuje odpowiednie wpisy w changelogu. Wykorzystuje
  zamrożony plik blokady (`lockfile`) dla przestrzeni roboczej oraz odizolowaną kopię
  commita. Polecenie `xec run release:check` w Kysera uruchamia
  `pnpm -r --include-workspace-root rebuild --pending`, buduje projekt za pomocą Turbo,
  przeprowadza audyt zablokowanych wersji, sprawdza przykłady z README oraz uruchamia testy
  pakietów przy maksymalnie dwóch równoległych zadaniach Turbo.
  Audyt łączy się z bazą OSV. Opcjonalna flaga `--offline` przy `--prepare`
  ogranicza instalację pnpm do lokalnego magazynu (store).
- **Akceptacja CLI.** Xec sprawdza spakowane pliki. Odizolowany konsument
  rozpakowuje kandydujące CLI, uruchamia plik wykonywalny z flagą `--version`,
  importuje publiczne API oraz sprawdza typy konfiguracji i seedów względem
  spakowanych deklaracji. Niepowodzenie weryfikacji blokuje utworzenie lokalnego tagu.
- **Publikacja.** Xec porównuje obiekty tagów lokalnych, zdalnych i GitHub,
  sprawdza repozytorium i ewentualne istniejące wydanie, a następnie wymaga pomyślnego
  wyniku CI. Sesja wydawcy jest wymagana wyłącznie dla brakujących publikacji. Xec weryfikuje
  metadane, kanał dystrybucji oraz sumę SHA-512 świeżo pobranych publicznych paczek
  dla całej serii. Nowsza wersja `latest` jest zachowywana.
- **GitHub.** Po weryfikacji rejestru Xec tworzy brakujące wydanie
  i odczytuje je z powrotem, aby sprawdzić jego tag, URL, stan publikacji, rodzaj
  wydania oraz notatki. Istniejący szkic (draft) lub inna treść wymagają ręcznego przeglądu.
  Xec pozostawia je bez zmian.

Notatki na GitHub zawierają listę pakietów oraz historię commitów. Aby opisać
wyłącznie zmiany od zweryfikowanego opublikowanego poprzednika, dodaj `--notes-from`
z jego pełnym identyfikatorem commita pisanym małymi literami do obu poleceń publikujących.
Używaj tej samej bazy przy każdej ponownej próbie i odzyskiwaniu wydania na GitHub.

Najnowsze stabilne wydanie GitHub Release wyzwala osobne wdrożenie Pages.
Potwierdź zadanie **verify** w uruchomieniu **Deploy Documentation** na gałęzi `main`
i otwórz jego adres URL w Pages. Aby ponowić próbę lub uwzględnić zmiany w dokumentacji,
postępuj zgodnie z [przewodnikiem publikacji witryny](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Aby zbudować obraz CLI, uruchom ręcznie workflow `cli-image.yml`
na stabilnym tagu wydania `v$VERSION`. Sprawdza on opublikowane
wydanie oraz manifest CLI, a następnie wypycha `ghcr.io/kysera-dev/cli:$VERSION`
bez tworzenia kolejnego GitHub Release.

## Odzyskiwanie częściowego wydania {#recover-a-partial-release}

Najpierw ustal, który krok został ukończony. Zachowaj plik `release.json`, dokładne
archiwa oraz wszelkie potwierdzenia `publication.jsonl`. Nigdy nie przesuwaj opublikowanego
tagu ani nie nadpisuj opublikowanej wersji.

| Ostatni znany wynik | Następne działanie |
| --- | --- |
| Przygotowanie nie powiodło się przed otagowaniem | Sprawdź lokalny commit i pierwszy nieudany test/etap. Usuń przyczynę i ponownie przejrzyj przygotowanie. |
| Wynik wypchnięcia (push) jest niejasny | Porównaj gałąź i tag z `origin`. W razie potrzeby powtórz `--push` na tym samym commicie. |
| CI oczekuje lub zakończyło się niepowodzeniem | Poczekaj na pomyślne uruchomienie push dla tego dokładnego commita. Zmiana w kodzie źródłowym wymaga nowego kandydata. |
| Żądanie wysłania lub żądanie do GitHub straciło odpowiedź | Powtórz tę samą operację `--ship --managed-registry`. `--resume --managed-registry` wybiera tę samą ścieżkę. |
| Brak zapisanego archiwum lub jego skrót (digest) się różni | Przywróć oryginalną paczkę z kopii zapasowej. Jeśli opublikowane bajty są sprzeczne, zatrzymaj proces i zbadaj problem przed wyborem nowej wersji. |

Wysyłki są widoczne pojedynczo. Przy ponownej próbie Xec sprawdza istniejące pakiety
oraz zarejestrowane wysyłki przed przesłaniem brakujących. Jeśli rejestr wciąż
indeksuje przesłany pakiet, zachowaj potwierdzenie i ponów weryfikację później.

**Odzyskiwanie wyłącznie dla GitHub.** Użyj tej ścieżki, gdy zdalny tag już istnieje, a
cały zestaw pakietów został już opublikowany. Najpierw przejrzyj plan lokalny.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Potwierdzone polecenie może utworzyć brakujące wydanie GitHub Release. Ponownie sprawdza
opublikowaną serię anonimowo — bez przesyłania plików, żądania sesji
wydawcy, przesuwania tagów ani wymagania nowego uruchomienia CI. Brakujący pakiet blokuje
odzyskiwanie. Użyj standardowej ścieżki publikacji, aby dokończyć niepełną wysyłkę.

Aby odzyskać starsze wydanie z poziomu nowszych narzędzi, dodaj
`--workspace /path/to/clean-tagged-checkout` do obu poleceń przeznaczonych wyłącznie dla GitHub.
Historyczna kopia robocza musi zawierać oryginalny tag, commit oraz zapisaną
paczkę. Ta opcja ma zastosowanie wyłącznie do `--github-only`.

## Weryfikacja narzędzi {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Sprawdzenia lokalne obejmują polecenia projektu oraz przykłady z README. Grupa
`tests` uruchamia również zestaw testów przestrzeni roboczej. Informacje o oddzielnym
środowisku integracyjnym znajdziesz w sekcji o [testowaniu na wielu bazach danych](/pl/docs/guides/multi-database#testing-across-databases).
