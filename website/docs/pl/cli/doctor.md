---
title: "doctor"
description: "Diagnostyka stanu środowiska, konfiguracji, sterownika i bazy danych"
slug: "/pl/docs/cli/doctor"
locale: "pl"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Jednorazowa kontrola poprawności środowiska. Sięgnij po `kysera doctor`, gdy coś działa nie tak — CLI nie może znaleźć pliku konfiguracyjnego, sterownik nie chce się załadować, migracje zachowują się nieoczekiwanie — albo użyj go jako pierwszego kroku w potoku CI, aby szybko wykryć błędy przed uruchomieniem migracji. Polecenie bada środowisko uruchomieniowe, wykrywanie i walidację konfiguracji, sterownik bazy danych, łączność z bazą danych, stan migracji oraz zainstalowane wersje pakietów `@kysera/*`, a następnie wyświetla raport ze statusami pass/warn/fail.

```bash
kysera doctor
```

## Opcje {#options}

| Opcja                 | Opis                          |
| --------------------- | ----------------------------- |
| `--json`              | Zwróć wynik w formacie JSON   |
| `-c, --config <path>` | Ścieżka do pliku konfiguracji |

## Co jest sprawdzane {#what-gets-checked}

Testy kontrolne mają nazwy w przestrzeni `<section>.<name>` i są pogrupowane w pięć sekcji:

| Sekcja     | Sprawdzane elementy                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Wersja Node względem ograniczenia `engines` CLI (`>=22.18.0`); platforma/architektura (raportuje Bun podczas działania w Bun)                                                       |
| `config`   | Który plik konfiguracyjny został wybrany podczas wykrywania (`--config` > `KYSERA_CONFIG` > wyszukiwanie w górę drzewa katalogów); widoczne zmienne środowiskowe (`DATABASE_URL`, `.env`); walidacja |
| `drivers`  | Czy sterownik dla skonfigurowanego dialektu (`pg`, `mysql2` lub `better-sqlite3`) da się zaimportować oraz jaka wersja jest rozwiązywana                                            |
| `database` | Łączność z pomiarem opóźnienia (`SELECT 1`); stan migracji (obecność tabeli śledzącej, liczba migracji wykonanych i oczekujących)                                                     |
| `versions` | Wersja samego CLI oraz każdego pakietu `@kysera/*` znalezionego w `node_modules`, z ostrzeżeniem w przypadku rozbieżności wersji względem CLI                                        |

Każda sonda raportuje wyniki testów zamiast przerywać działanie: uszkodzone środowisko jest tu oczekiwanym stanem wejściowym, więc nieudane sprawdzenie otrzymuje status `fail`, a pozostałe sekcje nadal są uruchamiane. Testy zależne od niespełnionego warunku wstępnego (brak skonfigurowanej bazy danych, nieosiągalna baza danych) są raportowane jako pominięte ostrzeżenia zamiast błędów.

## Kod wyjścia {#exit-code}

Polecenie `kysera doctor` kończy działanie z kodem `0`, gdy żaden test nie zakończy się niepowodzeniem — ostrzeżenia są dozwolone — oraz z kodem `1` w przeciwnym razie. Dzięki temu można je bezpośrednio wykorzystać jako bramkę w CI.

## Przykład {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## Wyjście JSON {#json-output}

Z flagą `--json` raport jest pojedynczym obiektem — `checks` to tablica elementów `{ id, status, detail }`, a `summary` agreguje ich liczby, przy czym `summary.status` odpowiada najgorszemu z pojedynczych statusów:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## Przepisy CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Ostrzeżenia mają charakter informacyjny"}
Oczekujące migracje, brak pliku konfiguracyjnego (używane są wartości domyślne) czy rozbieżność wersji `@kysera/*` są zgłaszane jako `warn`, a nie `fail` — kod wyjścia pozostaje `0`. Użyj bardziej restrykcyjnego wariantu `jq -e '.summary.status == "pass"'`, jeśli chcesz, aby ostrzeżenia również przerywały budowanie.
:::

## Zobacz także {#see-also}

- [health](/pl/docs/cli/health) — cykliczne kontrole stanu i metryki, gdy środowisko jest już sprawdzone
- [migrate](/pl/docs/cli/migrate) — reakcja na ostrzeżenie o oczekujących migracjach
- [Konfiguracja](/pl/docs/cli/configuration) — jak działa wykrywanie konfiguracji i jej pierwszeństwo
