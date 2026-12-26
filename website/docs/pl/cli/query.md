---
title: "query"
description: "Narzędzia i polecenia do obsługi zapytań bazodanowych"
slug: "/pl/docs/cli/query"
locale: "pl"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Narzędzia do zapytań bazodanowych umożliwiające filtrowanie według znaczników czasu, zarządzanie rekordami usuniętymi miękko oraz analizę zapytań.

## Polecenia {#commands}

| Polecenie      | Opis                                               |
| -------------- | -------------------------------------------------- |
| `by-timestamp` | Odpytuje rekordy według przedziałów czasowych    |
| `soft-deleted` | Zarządza rekordami usuniętymi miękko (soft delete) |
| `analyze`      | Analizuje wydajność zapytań                        |
| `explain`      | Wyświetla plan wykonania zapytania                 |

## by-timestamp {#by-timestamp}

Odpytuje rekordy według znacznika czasu z użyciem elastycznych zakresów dat.

```bash
kysera query by-timestamp [options]
```

### Opcje {#options}

| Opcja                 | Opis                                                               |
| --------------------- | ------------------------------------------------------------------ |
| `-t, --table <name>`  | Nazwa tabeli do odpytania (wymagane)                               |
| `-c, --column <name>` | Nazwa kolumny ze znacznikiem czasu (domyślnie: created_at)        |
| `--from <date>`       | Data początkowa (format ISO)                                       |
| `--to <date>`         | Data końcowa (format ISO)                                          |
| `--last <duration>`   | Ostatnie N godzin/dni/tygodni/miesięcy (np. 24h, 7d, 2w, 1m)       |
| `--order <dir>`       | Kierunek sortowania: asc lub desc (domyślnie: desc)                |
| `-l, --limit <n>`     | Limit zwracanych wyników (domyślnie: 100)                          |
| `--json`              | Zwraca wynik jako JSON                                             |
| `--config <path>`     | Ścieżka do pliku konfiguracyjnego                                  |

### Format czasu trwania {#duration-format}

Opcja `--last` akceptuje następujące formaty:

- `Nh` - Ostatnie N godzin (np. `24h`)
- `Nd` - Ostatnie N dni (np. `7d`)
- `Nw` - Ostatnie N tygodni (np. `2w`)
- `Nm` - Ostatnie N miesięcy (np. `1m`)

### Przykłady {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Wynik {#output}

Wyniki są wyświetlane w sformatowanej tabeli zawierającej wszystkie kolumny z odpytywanej tabeli. Wartości NULL są wyróżnione na szaro, a daty są formatowane jako ciągi ISO.

## soft-deleted {#soft-deleted}

Zarządza rekordami usuniętymi miękko w tabelach korzystających z wtyczki @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Opcje {#options-1}

| Opcja                 | Opis                                                            |
| --------------------- | --------------------------------------------------------------- |
| `-t, --table <name>`  | Nazwa tabeli do odpytania (wymagane)                            |
| `-c, --column <name>` | Nazwa kolumny miękkiego usuwania (domyślnie: deleted_at)        |
| `-r, --restore <id>`  | Przywraca rekord usunięty miękko według ID                      |
| `--purge`             | Trwale usuwa wszystkie rekordy usunięte miękko                  |
| `--force`             | Pomija potwierdzenie przy trwałym usuwaniu (`--purge`)          |
| `-l, --limit <n>`     | Limit zwracanych wyników (domyślnie: 100)                       |
| `--json`              | Zwraca wynik jako JSON                                          |
| `--config <path>`     | Ścieżka do pliku konfiguracyjnego                               |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: public)                   |

### Przykłady {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Analizuje wydajność zapytania i wskazuje możliwości optymalizacji.

```bash
kysera query analyze [options]
```

Zapytanie przekazuje się za pomocą `-q/--query` lub wczytuje z pliku za pomocą `-f/--file` — polecenie nie przyjmuje argumentu pozycyjnego.

### Opcje {#options-2}

| Opcja                   | Opis                                                               |
| ----------------------- | ------------------------------------------------------------------ |
| `-q, --query <sql>`     | Zapytanie SQL do analizy                                           |
| `-f, --file <path>`     | Wczytuje zapytanie z pliku                                         |
| `--format <type>`       | Format wyjściowy: simple, detailed, json (domyślnie: simple)       |
| `-i, --show-indexes`    | Wyświetla informacje o wykorzystaniu indeksów                      |
| `-s, --show-statistics` | Wyświetla statystyki tabeli                                        |
| `--suggestions`         | Wyświetla sugestie optymalizacyjne (domyślnie: true)               |
| `-b, --benchmark <n>`   | Uruchamia test wydajnościowy zapytania N razy (domyślnie: 1)       |
| `--json`                | Zwraca wyniki jako JSON (odpowiednik `--format json`)              |
| `-c, --config <path>`   | Ścieżka do pliku konfiguracyjnego                                  |

### Przykłady {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Wynik {#output-1}

Analiza obejmuje:

- Wykrywanie typu zapytania
- Odwołania do tabel
- Rekomendacje dotyczące użycia indeksów
- Potencjalne problemy z wydajnością
- Sugestie optymalizacyjne

## explain {#explain}

Wyświetla plan wykonania zapytania pochodzący z bazy danych.

```bash
kysera query explain [options]
```

Podobnie jak w przypadku `analyze`, zapytanie pochodzi z `-q/--query` lub `-f/--file` — polecenie nie przyjmuje argumentu pozycyjnego.

### Opcje {#options-3}

| Opcja                 | Opis                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| `-q, --query <sql>`   | Zapytanie SQL do wyjaśnienia                                           |
| `-f, --file <path>`   | Wczytuje zapytanie z pliku                                             |
| `-a, --analyze`       | Wykonuje zapytanie i wyświetla rzeczywiste czasy (EXPLAIN ANALYZE)     |
| `-v, --verbose`       | Wyświetla szczegółowe dane wyjściowe                                   |
| `--format <type>`     | Format wyjściowy: text, json, tree, yaml (domyślnie: text)             |
| `--buffers`           | Wyświetla użycie buforów (PostgreSQL)                                  |
| `--costs`             | Wyświetla szacowane koszty (domyślnie: true)                           |
| `--timing`            | Wyświetla informacje o czasach wykonania (domyślnie: true)             |
| `--summary`           | Wyświetla podsumowanie na końcu (domyślnie: true)                      |
| `--json`              | Zwraca wyniki jako JSON (odpowiednik `--format json`)                  |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                                      |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: public)                          |

### Przykłady {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Plany specyficzne dla bazy danych {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Przypadki użycia {#use-cases}

### Audyt ostatniej aktywności {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Zarządzanie miękkim usuwaniem {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Rozwiązywanie problemów z wydajnością {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Konfiguracja {#configuration}

Polecenia z grupy `query` korzystają z konfiguracji bazy danych z pliku `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Zobacz także {#see-also}

- [Polecenia debug](/pl/docs/cli/debug) - Debugowanie i profilowanie zapytań
- [@kysera/soft-delete](/pl/docs/plugins/soft-delete) - Wtyczka do miękkiego usuwania (soft delete)
- [Przewodnik po stronicowaniu](/pl/docs/guides/pagination) - Stronicowanie kursorowe i offsetowe
