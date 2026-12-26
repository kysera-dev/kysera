---
title: "audit"
description: "Rejestrowanie audytu i śledzenie historii"
slug: "/pl/docs/cli/audit"
locale: "pl"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Polecenia do rejestrowania audytu i śledzenia historii, służące do przeglądania, zarządzania oraz analizowania dzienników audytu.

## Polecenia {#commands}

| Polecenie | Opis                                              |
| --------- | ------------------------------------------------- |
| `init`    | Generuje migrację tworzącą tabelę audytu          |
| `logs`    | Odpytuje dzienniki audytu z użyciem filtrów       |
| `history` | Wyświetla oś czasu historii encji                 |
| `restore` | Przywraca encję z dziennika audytu                |
| `stats`   | Statystyki dziennika audytu                       |
| `cleanup` | Czyści stare wpisy dziennika audytu               |
| `compare` | Porównuje wersje encji                            |
| `diff`    | Pokazuje różnice między wersjami                  |

## init {#init}

Generuje migrację tworzącą tabelę dziennika audytu — alternatywę zarządzaną przez schemat dla automatycznego tworzenia tabeli przy pierwszym użyciu przez [@kysera/audit](/pl/docs/plugins/audit).

```bash
kysera audit init
```

### Opcje {#options}

| Opcja                 | Opis                                                                       |
| --------------------- | -------------------------------------------------------------------------- |
| `--table <name>`      | Nazwa tabeli audytu (domyślnie: z konfiguracji lub `audit_logs`)           |
| `--dialect-ddl`       | Generuje DDL dostosowany do dialektu zamiast przenośnego schematu wtyczki  |
| `-d, --dir <path>`    | Katalog migracji (domyślnie: z konfiguracji)                               |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                                         |

### Przenośny DDL a DDL dostosowany do dialektu {#portable-vs-dialect-tuned-ddl}

Domyślnie migracja odpowiada **przenośnemu** schematowi tworzonemu automatycznie przez wtyczkę: wszędzie kolumny `TEXT`, dane JSON przechowywane jako zserializowany tekst, `changed_at` jako ciąg znaków w formacie ISO-8601. Działa to identycznie w PostgreSQL, MySQL oraz SQLite.

Opcja `--dialect-ddl` poświęca przenośność na rzecz możliwości odpytywania w skonfigurowanym dialekcie:

| Dialekt    | Dostosowane typy                                        | Dodatki                                                        |
| ---------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| PostgreSQL | Dane `JSONB`, `TIMESTAMPTZ`, klucz główny `IDENTITY`    | Indeksy na `(table_name, entity_id)` oraz `changed_at`         |
| MySQL      | Dane `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`            | Te same indeksy                                                |
| SQLite     | Typy przenośne (TEXT i tak jest typem natywnym)         | Te same indeksy                                                |

Wtyczka zapisuje te same wartości w obu trybach (ciągi JSON i znaczniki czasu ISO są konwertowane przez bazę danych) — jednak migracja dostosowana do dialektu jest powiązana z tym konkretnym dialektem. Opcja `--dialect-ddl` wymaga ustawienia `database.dialect` w konfiguracji.

### Przykład {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Polecenie respektuje globalną flagę `--dry-run` (raportuje bez zapisu) oraz globalną flagę `--json` (zwraca `{ file, table, mode, dialect }`, gdzie `mode` to `"portable"` lub `"dialect"`). Odmawia nadpisania istniejącego pliku migracji o tej samej nazwie.

## logs {#logs}

Odpytuje dzienniki audytu z użyciem elastycznych opcji filtrowania.

```bash
kysera audit logs [options]
```

### Opcje {#options-1}

| Opcja                    | Opis                                                   |
| ------------------------ | ------------------------------------------------------ |
| `-t, --table <name>`     | Filtruj według nazwy tabeli                            |
| `-u, --user <id>`        | Filtruj według identyfikatora użytkownika              |
| `-a, --action <type>`    | Filtruj według akcji: INSERT, UPDATE, DELETE           |
| `-l, --limit <n>`        | Ogranicz liczbę wyników (domyślnie: 50)                |
| `--since <datetime>`     | Pokaż wpisy od podanej daty i czasu (ISO 8601)         |
| `--until <datetime>`     | Pokaż wpisy do podanej daty i czasu (ISO 8601)         |
| `-e, --entity-id <id>`   | Filtruj według identyfikatora encji                    |
| `--json`                 | Wyjście w formacie JSON                                |
| `-v, --verbose`          | Pokaż szczegółowe informacje, w tym zmiany             |
| `-c, --config <path>`    | Ścieżka do pliku konfiguracyjnego                     |
| `-s, --schema <name>`    | Nazwa schematu PostgreSQL (domyślnie: public)          |

### Przykłady {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Wyjście {#output}

**Widok tabeli (domyślny):**

| ID  | Czas               | Tabela | Akcja | Encja   | Użytkownik | Zmiany |
| --- | ------------------ | ------ | ----- | ------- | ---------- | ------ |
| 123 | `2025-01-15 10:00` | users  | ~     | user-1  | admin      | 3      |
| 122 | `2025-01-15 09:45` | orders | +     | order-5 | system     | -      |

Symbole akcji:

- `+` INSERT (zielony)
- `~` UPDATE (żółty)
- `-` DELETE (czerwony)

**Widok szczegółowy (z `--verbose`):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Wyświetla pełną oś czasu historii dla określonej encji.

```bash
kysera audit history <table> <id> [options]
```

### Argumenty {#arguments}

| Argument | Opis                 |
| -------- | -------------------- |
| `table`  | Nazwa tabeli         |
| `id`     | Identyfikator encji  |

### Opcje {#options-2}

| Opcja                 | Opis                                                     |
| --------------------- | -------------------------------------------------------- |
| `-l, --limit <n>`     | Ogranicz liczbę wyników (domyślnie: 20)                  |
| `--show-values`       | Pokaż zmienione wartości                                 |
| `--json`              | Wyjście w formacie JSON                                  |
| `--reverse`           | Pokaż od najstarszych (domyślnie: od najnowszych)        |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                       |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: public)            |

### Przykłady {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Wyjście {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Przywraca encję do poprzedniego stanu z dziennika audytu.

```bash
kysera audit restore <audit-id> [options]
```

### Argumenty {#arguments-1}

| Argument   | Opis                                                |
| ---------- | --------------------------------------------------- |
| `audit-id` | ID wpisu dziennika audytu, z którego przywrócić     |

### Opcje {#options-3}

| Opcja                 | Opis                                |
| --------------------- | ----------------------------------- |
| `--dry-run`           | Podgląd przywracania bez wykonania  |
| `--force`             | Pomiń pytanie o potwierdzenie       |
| `--json`              | Wyjście w formacie JSON             |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego  |

### Przykłady {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Wyjście {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Wyświetla statystyki i podsumowania dziennika audytu.

```bash
kysera audit stats [options]
```

### Opcje {#options-4}

| Opcja                     | Opis                                                     |
| ------------------------- | -------------------------------------------------------- |
| `-t, --table <name>`      | Filtruj statystyki według nazwy tabeli                   |
| `-u, --user <id>`         | Filtruj statystyki według identyfikatora użytkownika     |
| `-p, --period <duration>` | Przedział czasu: 1h, 1d, 1w, 1m (domyślnie: 1d)          |
| `-f, --format <type>`     | Format wyjścia: table, json, chart (domyślnie: table)    |
| `-c, --config <path>`     | Ścieżka do pliku konfiguracyjnego                       |

### Przykłady {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Wyjście {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Czyści stare wpisy dziennika audytu w celu zarządzania miejscem.

```bash
kysera audit cleanup [options]
```

### Opcje {#options-5}

| Opcja                     | Opis                                                |
| ------------------------- | --------------------------------------------------- |
| `--older-than <duration>` | Usuń wpisy starsze niż podany czas (30d, 3m, 1y)    |
| `-t, --table <name>`      | Wyczyść tylko określoną tabelę                      |
| `--dry-run`               | Podgląd czyszczenia bez usuwania                    |
| `--force`                 | Pomiń pytanie o potwierdzenie                       |
| `--batch-size <n>`        | Usuwaj partiami (domyślnie: 1000)                   |
| `-c, --config <path>`     | Ścieżka do pliku konfiguracyjnego                  |

### Przykłady {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Wyjście {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

Porównuje dwie wersje encji.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argumenty {#arguments-2}

| Argument | Opis                                 |
| -------- | ------------------------------------ |
| `id1`    | ID pierwszego wpisu dziennika audytu |
| `id2`    | ID drugiego wpisu dziennika audytu   |

### Opcje {#options-6}

| Opcja                 | Opis                               |
| --------------------- | ---------------------------------- |
| `--json`              | Wyjście w formacie JSON            |
| `--show-values`       | Pokaż pełne wartości pól           |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego |

### Przykłady {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Pokazuje różnice między wersjami encji.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argumenty {#arguments-3}

| Argument | Opis                                                                           |
| -------- | ------------------------------------------------------------------------------ |
| `table`  | Nazwa tabeli                                                                   |
| `id`     | Identyfikator encji                                                            |
| `from`   | Początkowe ID wpisu dziennika audytu lub znacznik czasu (opcjonalnie)          |
| `to`     | Końcowe ID wpisu dziennika audytu lub znacznik czasu (opcjonalnie, domyślnie: bieżąca) |

### Opcje {#options-7}

| Opcja                 | Opis                               |
| --------------------- | ---------------------------------- |
| `--json`              | Wyjście w formacie JSON            |
| `-u, --unified`       | Pokaż w formacie unified diff      |
| `--no-color`          | Wyłącz kolorowanie wyjścia         |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego |

### Przykłady {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Wymagania {#requirements}

Polecenia zapytań (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) działają na tabeli zapisywanej przez `@kysera/audit` — z kolumnami `operation`, `changed_by` i `changed_at` oraz danymi JSON przechowywanymi jako tekst — w **PostgreSQL, MySQL oraz SQLite** (istnienie tabeli jest sprawdzane poprzez introspekcję bazy danych, a nie `information_schema`). Nazwa tabeli odpowiada wartości `plugins.audit.auditTable` z konfiguracji (domyślnie `audit_logs`). Jeśli tabela nie istnieje, zamiast błędu wyświetli się krótka wskazówka dotycząca konfiguracji.

Aby skonfigurować tabelę, wygeneruj i uruchom migrację:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tabele audytu z wersji Kysera starszych niż 0.9"}
Bardzo stare tabele audytu używały kolumn `action`, `user_id` oraz `created_at`. Polecenia zapytań korzystają obecnie z aktualnego schematu wtyczki (`operation` / `changed_by` / `changed_at`); dla starszej tabeli sprzed wersji 0.9 zakończą się błędami nieznanej kolumny. Przeprowadź migrację takich tabel, zmieniając nazwy kolumn (np. `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, a analogicznie `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Zobacz także {#see-also}

- [@kysera/audit](/pl/docs/plugins/audit) - Konfiguracja wtyczki audytu
- [Polecenia historii](/pl/docs/cli/query) - Zapytania według znacznika czasu
- [Polecenia debugowania](/pl/docs/cli/debug) - Analiza błędów
