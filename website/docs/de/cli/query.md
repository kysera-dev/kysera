---
title: "query"
description: "Dienstprogramme und Werkzeuge für Datenbankabfragen"
slug: "/de/docs/cli/query"
locale: "de"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Dienstprogramme für Datenbankabfragen zu zeitstempelbasierten Abfragen, per Soft Delete gelöschten Datensätzen und zur Abfrageanalyse.

## Befehle {#commands}

| Befehl         | Beschreibung                                   |
| -------------- | ---------------------------------------------- |
| `by-timestamp` | Datensätze nach Zeitstempelbereichen abfragen  |
| `soft-deleted` | Per Soft Delete gelöschte Datensätze verwalten |
| `analyze`      | Abfrageleistung analysieren                    |
| `explain`      | Ausführungsplan einer Abfrage anzeigen         |

## by-timestamp {#by-timestamp}

Fragt Datensätze nach Zeitstempeln mit flexiblen Datumsbereichen ab.

```bash
kysera query by-timestamp [options]
```

### Optionen {#options}

| Option                | Beschreibung                                                |
| --------------------- | ----------------------------------------------------------- |
| `-t, --table <name>`  | Abzufragender Tabellenname (erforderlich)                   |
| `-c, --column <name>` | Name der Zeitstempelspalte (Standard: created_at)           |
| `--from <date>`       | Startdatum (ISO-Format)                                     |
| `--to <date>`         | Enddatum (ISO-Format)                                       |
| `--last <duration>`   | Letzte N Stunden/Tage/Wochen/Monate (z. B. 24h, 7d, 2w, 1m) |
| `--order <dir>`       | Sortierreihenfolge: asc oder desc (Standard: desc)          |
| `-l, --limit <n>`     | Ergebnisse begrenzen (Standard: 100)                        |
| `--json`              | Ausgabe als JSON                                            |
| `--config <path>`     | Pfad zur Konfigurationsdatei                                |

### Zeitspannenformat {#duration-format}

Die Option `--last` akzeptiert folgende Formate:

- `Nh` - Letzte N Stunden (z. B. `24h`)
- `Nd` - Letzte N Tage (z. B. `7d`)
- `Nw` - Letzte N Wochen (z. B. `2w`)
- `Nm` - Letzte N Monate (z. B. `1m`)

### Beispiele {#examples}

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

### Ausgabe {#output}

Die Ergebnisse werden in einer formatierten Tabelle angezeigt, die alle Spalten der abgefragten Tabelle enthält. NULL-Werte werden grau dargestellt, Daten werden als ISO-Strings formatiert.

## soft-deleted {#soft-deleted}

Verwaltet per Soft Delete gelöschte Datensätze in Tabellen, die das Plugin @kysera/soft-delete verwenden.

```bash
kysera query soft-deleted [options]
```

### Optionen {#options-1}

| Option                | Beschreibung                                                        |
| --------------------- | ------------------------------------------------------------------- |
| `-t, --table <name>`  | Abzufragender Tabellenname (erforderlich)                           |
| `-c, --column <name>` | Name der Soft-Delete-Spalte (Standard: deleted_at)                  |
| `-r, --restore <id>`  | Per Soft Delete gelöschten Datensatz anhand der ID wiederherstellen |
| `--purge`             | Alle per Soft Delete gelöschten Datensätze endgültig löschen        |
| `--force`             | Bestätigung beim endgültigen Löschen überspringen                   |
| `-l, --limit <n>`     | Ergebnisse begrenzen (Standard: 100)                                |
| `--json`              | Ausgabe als JSON                                                    |
| `--config <path>`     | Pfad zur Konfigurationsdatei                                        |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: public)                            |

### Beispiele {#examples-1}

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

Analysiert die Abfrageleistung und identifiziert Optimierungspotenziale.

```bash
kysera query analyze [options]
```

Die Abfrage wird über `-q/--query` übergeben oder mit `-f/--file` aus einer Datei gelesen — es gibt kein Positionsargument.

### Optionen {#options-2}

| Option                  | Beschreibung                                             |
| ----------------------- | -------------------------------------------------------- |
| `-q, --query <sql>`     | Zu analysierende SQL-Abfrage                             |
| `-f, --file <path>`     | Abfrage aus Datei lesen                                  |
| `--format <type>`       | Ausgabeformat: simple, detailed, json (Standard: simple) |
| `-i, --show-indexes`    | Informationen zur Indexnutzung anzeigen                  |
| `-s, --show-statistics` | Tabellenstatistiken anzeigen                             |
| `--suggestions`         | Optimierungsvorschläge anzeigen (Standard: true)         |
| `-b, --benchmark <n>`   | Benchmark der Abfrage mit N Durchläufen (Standard: 1)    |
| `--json`                | Ergebnisse als JSON ausgeben (wie `--format json`)       |
| `-c, --config <path>`   | Pfad zur Konfigurationsdatei                             |

### Beispiele {#examples-2}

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

### Ausgabe {#output-1}

Die Analyse umfasst:

- Erkennung des Abfragetyps
- Tabellenreferenzen
- Empfehlungen zur Indexnutzung
- Potenzielle Leistungsprobleme
- Optimierungsvorschläge

## explain {#explain}

Zeigt den Ausführungsplan einer Abfrage aus der Datenbank an.

```bash
kysera query explain [options]
```

Wie bei `analyze` wird die Abfrage über `-q/--query` oder `-f/--file` übergeben — es gibt kein Positionsargument.

### Optionen {#options-3}

| Option                | Beschreibung                                                          |
| --------------------- | --------------------------------------------------------------------- |
| `-q, --query <sql>`   | Zu erklärende SQL-Abfrage                                             |
| `-f, --file <path>`   | Abfrage aus Datei lesen                                               |
| `-a, --analyze`       | Abfrage ausführen und tatsächliche Zeiten anzeigen (EXPLAIN ANALYZE)  |
| `-v, --verbose`       | Ausführliche Ausgabe anzeigen                                         |
| `--format <type>`     | Ausgabeformat: text, json, tree, yaml (Standard: text)                |
| `--buffers`           | Puffernutzung anzeigen (PostgreSQL)                                   |
| `--costs`             | Kostenschätzungen anzeigen (Standard: true)                           |
| `--timing`            | Zeitinformationen anzeigen (Standard: true)                           |
| `--summary`           | Zusammenfassung am Ende anzeigen (Standard: true)                     |
| `--json`              | Ergebnisse als JSON ausgeben (wie `--format json`)                    |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                                          |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: public)                              |

### Beispiele {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Datenbankspezifische Ausführungspläne {#database-specific-plans}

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

## Anwendungsfälle {#use-cases}

### Aktuelle Aktivitäten prüfen {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Soft Deletes verwalten {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Leistungsanalyse und Fehlerbehebung {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Konfiguration {#configuration}

Die Query-Befehle verwenden die Datenbankkonfiguration aus `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Siehe auch {#see-also}

- [Debug-Befehle](/de/docs/cli/debug) - Abfrage-Debugging und Profiling
- [@kysera/soft-delete](/de/docs/plugins/soft-delete) - Soft-Delete-Plugin
- [Leitfaden zur Paginierung](/de/docs/guides/pagination) - Cursor- und Offset-Paginierung
