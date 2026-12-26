---
title: "plugin"
description: "Zarządzanie wtyczkami i ich konfiguracja"
slug: "/pl/docs/cli/plugin"
locale: "pl"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Narzędzia do zarządzania wtyczkami i ich konfiguracji, umożliwiające wyszukiwanie, włączanie oraz konfigurowanie wtyczek Kysera.

## Polecenia {#commands}

| Polecenie | Opis                                           |
| --------- | ---------------------------------------------- |
| `list`    | Wyświetla dostępne i zainstalowane wtyczki     |
| `enable`  | Włącza wtyczkę                                 |
| `disable` | Wyłącza wtyczkę                                |
| `config`  | Konfiguruje ustawienia wtyczki                 |

## list {#list}

Domyślne listowanie sprawdza zainstalowane pakiety w `node_modules/@kysera` oraz lokalne wpisy w `plugins/`. Flaga `--available` wyświetla wbudowany katalog, którego przykładowe wersje nie odzwierciedlają rejestru. Jeśli ustawione są obie flagi, pierwszeństwo ma `--installed`.

```bash
kysera plugin list [options]
```

### Opcje {#options}

| Opcja                   | Opis                                           |
| ----------------------- | ---------------------------------------------- |
| `--installed`           | Pokaż tylko zainstalowane wtyczki              |
| `--available`           | Pokaż wbudowany katalog                        |
| `--enabled`             | Pokaż tylko włączone wtyczki                   |
| `--disabled`            | Pokaż tylko wyłączone wtyczki                  |
| `-c, --category <type>` | Filtruj według kategorii                       |
| `-s, --search <query>`  | Szukaj wtyczek według nazwy lub opisu          |
| `--show-details`        | Pokaż szczegółowe informacje o wtyczce         |
| `--json`                | Wyjście w formacie JSON                        |
| `--config <path>`       | Ścieżka do pliku konfiguracyjnego             |

### Kategorie wtyczek {#plugin-categories}

| Kategoria    | Opis                                |
| ------------ | ----------------------------------- |
| `database`   | Wtyczki poziomu bazy danych         |
| `schema`     | Wtyczki modyfikujące schemat        |
| `query`      | Wtyczki rozszerzające zapytania     |
| `audit`      | Wtyczki audytu i logowania          |
| `cache`      | Wtyczki buforowania (cache)         |
| `validation` | Wtyczki walidacji                   |

### Przykłady {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Dane wyjściowe {#output}

Lokalna lista pobiera nazwy i wersje z manifestów pakietów. Użyj `--show-details`, aby zobaczyć dodatkowe metadane, jeśli są dostępne. Wskazany stan włączenia odzwierciedla wczytaną konfigurację. Sprawdź konfigurację executora aplikacji, aby zweryfikować działanie w środowisku uruchomieniowym.

### Status wtyczki {#plugin-status}

| Status        | Wskaźnik | Opis                                        |
| ------------- | -------- | ------------------------------------------- |
| Włączona      | ●        | Włączona w konfiguracji                     |
| Wyłączona     | ●        | Wtyczka jest zainstalowana, ale nieaktywna  |
| Zainstalowana | ●        | Wtyczka jest zainstalowana, status nieznany |
| Dostępna      | ◯        | Wymieniona we wbudowanym katalogu           |

## enable {#enable}

Włącza zainstalowaną wtyczkę.

```bash
kysera plugin enable [name] [options]
```

### Argumenty {#arguments}

| Argument | Opis                                                          |
| -------- | ------------------------------------------------------------- |
| `name`   | Nazwa wtyczki (np. `@kysera/audit`); opcjonalna z `--all`     |

### Opcje {#options-1}

| Opcja             | Opis                                     |
| ----------------- | ---------------------------------------- |
| `--all`           | Włącz wszystkie zainstalowane wtyczki    |
| `-f, --force`     | Wymuś włączenie bez sprawdzeń            |
| `--configure`     | Skonfiguruj wtyczkę po włączeniu         |
| `--restart`       | Wyświetl przypomnienie o restarcie       |
| `--json`          | Wyjście w formacie JSON                  |
| `--config <path>` | Ścieżka do pliku konfiguracyjnego       |

### Przykłady {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Działanie {#effect}

CLI waliduje wtyczkę i zapisuje jej stan włączenia w wybranej konfiguracji. Flaga `--restart` wyświetla przypomnienie. Zastosuj nową konfigurację w swojej aplikacji i w razie potrzeby uruchom ją ponownie osobno.

## disable {#disable}

Wyłącza włączoną wtyczkę bez jej odinstalowywania.

```bash
kysera plugin disable [name] [options]
```

### Argumenty {#arguments-1}

| Argument | Opis                                                          |
| -------- | ------------------------------------------------------------- |
| `name`   | Nazwa wtyczki (np. `@kysera/audit`); opcjonalna z `--all`     |

### Opcje {#options-2}

| Opcja             | Opis                                          |
| ----------------- | --------------------------------------------- |
| `--all`           | Wyłącz wszystkie włączone wtyczki             |
| `-f, --force`     | Wymuś wyłączenie bez sprawdzania zależności   |
| `--keep-config`   | Zachowaj konfigurację wtyczki                 |
| `--restart`       | Wyświetl przypomnienie o restarcie            |
| `--json`          | Wyjście w formacie JSON                       |
| `--config <path>` | Ścieżka do pliku konfiguracyjnego            |

### Przykłady {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Działanie {#effect-1}

CLI zapisuje `enabled: false` i pozostawia pakiet zainstalowany. Użyj `--keep-config`, aby zachować ustawienia. Działająca aplikacja nadal korzysta z dotychczasowych wtyczek, dopóki nie przeładuje konfiguracji.

## config {#config}

Konfiguruje ustawienia wtyczki.

```bash
kysera plugin config [name] [options]
```

### Argumenty {#arguments-2}

| Argument | Opis                                        |
| -------- | ------------------------------------------- |
| `name`   | Nazwa wtyczki (np. `@kysera/soft-delete`)   |

### Opcje {#options-3}

| Opcja             | Opis                                         |
| ----------------- | -------------------------------------------- |
| `-g, --get <key>` | Pobierz wartość konfiguracji                 |
| `-s, --set <key>` | Ustaw klucz konfiguracji                     |
| `--value <value>` | Wartość dla klucza podanego przez `--set`    |
| `--reset`         | Przywróć domyślną konfigurację               |
| `--force`         | Potwierdź reset bez pytania o zgodę          |
| `--show`          | Pokaż bieżącą konfigurację                   |
| `--edit`          | Edytuj konfigurację interaktywnie            |
| `--validate`      | Zwaliduj konfigurację                        |
| `--export <file>` | Eksportuj konfigurację do pliku              |
| `--import <file>` | Importuj konfigurację z pliku                |
| `--json`          | Wyjście w formacie JSON                      |
| `--config <path>` | Ścieżka do pliku konfiguracyjnego            |

Ustawianie wartości wykorzystuje parę `--set <key> --value <value>` — jeden klucz na wywołanie; uruchom polecenie ponownie dla każdego kolejnego klucza.

### Przykłady {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Konfiguracja w pliku kysera.config.ts {#configuration-in-kyseraconfigts}

Konfiguracja wtyczek jest przechowywana w pliku konfiguracyjnym pod kluczami `softDelete`, `timestamps`, `audit` oraz `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Oficjalne wtyczki {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Obsługa miękkiego usuwania (soft delete) z automatycznym filtrowaniem.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Automatyczne znaczniki czasu `created_at` i `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Kompleksowe logowanie audytowe.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security dla aplikacji wielodostępnych (multi-tenant).

```bash
kysera plugin enable @kysera/rls
```

## Własne wtyczki {#custom-plugins}

Możesz tworzyć własne wtyczki w katalogu `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Własne wtyczki są automatycznie wykrywane przez polecenie `kysera plugin list`.

## Zobacz także {#see-also}

- [Przegląd wtyczek](/pl/docs/plugins/overview) - Architektura wtyczek
- [@kysera/soft-delete](/pl/docs/plugins/soft-delete) - Wtyczka soft delete
- [@kysera/audit](/pl/docs/plugins/audit) - Wtyczka audytu
- [@kysera/timestamps](/pl/docs/plugins/timestamps) - Wtyczka znaczników czasu
- [Tworzenie wtyczek](/pl/docs/plugins/authoring-guide) - Tworzenie własnych wtyczek

## Użycie nieinteraktywne i anulowanie {#non-interactive-use-and-cancellation}

Polecenia `plugin enable --all`, `plugin disable --all` oraz `plugin config --reset`
wymagają jawnego potwierdzenia. W środowiskach CI, potokach (pipes) lub w trybie `--json` dodaj
jawnie flagę `--force`. W przypadku `enable` i `disable` flaga `--force` pomija również
udokumentowane sprawdzenia wtyczek; nie służy wyłącznie do sterowania wyświetlaniem. Wybór
wtyczki oraz edycja jej pól wymagają terminala interaktywnego. W automatyzacji podawaj
jawną nazwę i używaj `--set --value`. Anulowanie wyboru lub edycji dowolnego pola przerywa
operację bez zapisywania częściowej konfiguracji.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
