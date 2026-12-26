---
title: "audit"
description: "Audit-Protokollierung und Verlaufsverfolgung"
slug: "/de/docs/cli/audit"
locale: "de"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Befehle für Audit-Protokollierung und Verlaufsverfolgung zum Anzeigen, Verwalten und Analysieren von Audit-Logs.

## Befehle {#commands}

| Befehl    | Beschreibung                                                     |
| --------- | ---------------------------------------------------------------- |
| `init`    | Eine Migration erzeugen, die die Audit-Tabelle erstellt          |
| `logs`    | Audit-Logs mit Filtern abfragen                                  |
| `history` | Verlaufszeitleiste einer Entität anzeigen                        |
| `restore` | Entität aus dem Audit-Log wiederherstellen                       |
| `stats`   | Audit-Log-Statistiken                                            |
| `cleanup` | Alte Audit-Logs bereinigen                                       |
| `compare` | Entitätsversionen vergleichen                                    |
| `diff`    | Unterschiede zwischen Versionen anzeigen                         |

## init {#init}

Erzeugt eine Migration, die die Audit-Log-Tabelle erstellt – die schemaverwaltete Alternative dazu, die Tabelle bei der ersten Verwendung automatisch von [@kysera/audit](/de/docs/plugins/audit) erstellen zu lassen.

```bash
kysera audit init
```

### Optionen {#options}

| Option                | Beschreibung                                                                 |
| --------------------- | ---------------------------------------------------------------------------- |
| `--table <name>`      | Name der Audit-Tabelle (Standard: aus Konfiguration oder `audit_logs`)       |
| `--dialect-ddl`       | Dialektoptimiertes DDL anstelle des portablen Plugin-Schemas ausgeben        |
| `-d, --dir <path>`    | Migrationsverzeichnis (Standard: aus Konfiguration)                          |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                                                 |

### Portables vs. dialektoptimiertes DDL {#portable-vs-dialect-tuned-ddl}

Standardmäßig entspricht die Migration dem **portablen** Schema, das das Plugin automatisch erstellt: überall `TEXT`-Spalten, JSON-Nutzdaten als serialisierter Text gespeichert, `changed_at` als ISO-8601-Zeichenkette. Das funktioniert identisch unter PostgreSQL, MySQL und SQLite.

`--dialect-ddl` tauscht Portabilität gegen bessere Abfragbarkeit im konfigurierten Dialekt:

| Dialekt    | Optimierte Typen                                         | Extras                                                         |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| PostgreSQL | `JSONB`-Nutzdaten, `TIMESTAMPTZ`, `IDENTITY`-Primärschlüssel | Indizes auf `(table_name, entity_id)` und `changed_at`         |
| MySQL      | `JSON`-Nutzdaten, `DATETIME(3)`, `AUTO_INCREMENT`        | Gleiche Indizes                                                |
| SQLite     | Portable Typen (`TEXT` ist ohnehin nativ)                | Gleiche Indizes                                                |

Das Plugin schreibt in beiden Fällen dieselben Werte (JSON-Zeichenketten und ISO-Zeitstempel werden von der Datenbank konvertiert) – eine dialektoptimierte Migration ist jedoch an diesen Dialekt gebunden. `--dialect-ddl` erfordert `database.dialect` in Ihrer Konfiguration.

### Beispiel {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Der Befehl berücksichtigt das globale `--dry-run` (meldet ohne zu schreiben) und das globale `--json` (gibt `{ file, table, mode, dialect }` aus, wobei `mode` entweder `"portable"` oder `"dialect"` ist). Er weigert sich, eine vorhandene Migrationsdatei mit demselben Namen zu überschreiben.

## logs {#logs}

Audit-Logs mit flexiblen Filteroptionen abfragen.

```bash
kysera audit logs [options]
```

### Optionen {#options-1}

| Option                   | Beschreibung                                              |
| ------------------------ | --------------------------------------------------------- |
| `-t, --table <name>`     | Nach Tabellenname filtern                                 |
| `-u, --user <id>`        | Nach Benutzer-ID filtern                                  |
| `-a, --action <type>`    | Nach Aktion filtern: INSERT, UPDATE, DELETE               |
| `-l, --limit <n>`        | Anzahl der Ergebnisse begrenzen (Standard: 50)            |
| `--since <datetime>`     | Logs ab Zeitpunkt anzeigen (ISO 8601)                     |
| `--until <datetime>`     | Logs bis Zeitpunkt anzeigen (ISO 8601)                    |
| `-e, --entity-id <id>`   | Nach Entitäts-ID filtern                                  |
| `--json`                 | Als JSON ausgeben                                         |
| `-v, --verbose`          | Detaillierte Informationen einschließlich Änderungen zeigen |
| `-c, --config <path>`    | Pfad zur Konfigurationsdatei                              |
| `-s, --schema <name>`    | PostgreSQL-Schemaname (Standard: public)                  |

### Beispiele {#examples}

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

### Ausgabe {#output}

**Tabellenansicht (Standard):**

| ID  | Zeit               | Tabelle | Aktion | Entität | Benutzer | Änderungen |
| --- | ------------------ | ------- | ------ | ------- | -------- | ---------- |
| 123 | `2025-01-15 10:00` | users   | ~      | user-1  | admin    | 3          |
| 122 | `2025-01-15 09:45` | orders  | +      | order-5 | system   | -          |

Aktionssymbole:

- `+` INSERT (grün)
- `~` UPDATE (gelb)
- `-` DELETE (rot)

**Ausführliche Ansicht (mit `--verbose`):**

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

Die vollständige Verlaufszeitleiste für eine bestimmte Entität anzeigen.

```bash
kysera audit history <table> <id> [options]
```

### Argumente {#arguments}

| Argument | Beschreibung |
| -------- | ------------ |
| `table`  | Tabellenname |
| `id`     | Entitäts-ID  |

### Optionen {#options-2}

| Option                | Beschreibung                                             |
| --------------------- | -------------------------------------------------------- |
| `-l, --limit <n>`     | Anzahl der Ergebnisse begrenzen (Standard: 20)           |
| `--show-values`       | Geänderte Werte anzeigen                                 |
| `--json`              | Als JSON ausgeben                                        |
| `--reverse`           | Älteste zuerst anzeigen (Standard: neueste zuerst)       |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                             |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: public)                 |

### Beispiele {#examples-1}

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

### Ausgabe {#output-1}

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

Eine Entität aus dem Audit-Log auf einen früheren Zustand wiederherstellen.

```bash
kysera audit restore <audit-id> [options]
```

### Argumente {#arguments-1}

| Argument   | Beschreibung                                    |
| ---------- | ----------------------------------------------- |
| `audit-id` | Audit-Log-ID für die Wiederherstellung          |

### Optionen {#options-3}

| Option                | Beschreibung                                      |
| --------------------- | ------------------------------------------------- |
| `--dry-run`           | Vorschau der Wiederherstellung ohne Ausführung    |
| `--force`             | Bestätigungsabfrage überspringen                  |
| `--json`              | Als JSON ausgeben                                 |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                      |

### Beispiele {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Ausgabe {#output-2}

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

Audit-Log-Statistiken und Auswertungen anzeigen.

```bash
kysera audit stats [options]
```

### Optionen {#options-4}

| Option                    | Beschreibung                                             |
| ------------------------- | -------------------------------------------------------- |
| `-t, --table <name>`      | Statistiken nach Tabellenname filtern                    |
| `-u, --user <id>`         | Statistiken nach Benutzer-ID filtern                     |
| `-p, --period <duration>` | Zeitraum: 1h, 1d, 1w, 1m (Standard: 1d)                  |
| `-f, --format <type>`     | Ausgabeformat: table, json, chart (Standard: table)      |
| `-c, --config <path>`     | Pfad zur Konfigurationsdatei                             |

### Beispiele {#examples-3}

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

### Ausgabe {#output-3}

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

Alte Audit-Logs bereinigen, um Speicherplatz zu verwalten.

```bash
kysera audit cleanup [options]
```

### Optionen {#options-5}

| Option                    | Beschreibung                                             |
| ------------------------- | -------------------------------------------------------- |
| `--older-than <duration>` | Logs löschen, die älter als die Dauer sind (30d, 3m, 1y) |
| `-t, --table <name>`      | Nur eine bestimmte Tabelle bereinigen                    |
| `--dry-run`               | Vorschau der Bereinigung ohne Löschen                    |
| `--force`                 | Bestätigungsabfrage überspringen                         |
| `--batch-size <n>`        | In Stapeln löschen (Standard: 1000)                      |
| `-c, --config <path>`     | Pfad zur Konfigurationsdatei                             |

### Beispiele {#examples-4}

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

### Ausgabe {#output-4}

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

Zwei Versionen einer Entität vergleichen.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argumente {#arguments-2}

| Argument | Beschreibung         |
| -------- | -------------------- |
| `id1`    | Erste Audit-Log-ID   |
| `id2`    | Zweite Audit-Log-ID  |

### Optionen {#options-6}

| Option                | Beschreibung                 |
| --------------------- | ---------------------------- |
| `--json`              | Als JSON ausgeben            |
| `--show-values`       | Vollständige Feldwerte zeigen |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei |

### Beispiele {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Unterschiede zwischen Entitätsversionen anzeigen.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argumente {#arguments-3}

| Argument | Beschreibung                                                       |
| -------- | ------------------------------------------------------------------ |
| `table`  | Tabellenname                                                       |
| `id`     | Entitäts-ID                                                        |
| `from`   | Start-Audit-Log-ID oder Zeitstempel (optional)                     |
| `to`     | Ziel-Audit-Log-ID oder Zeitstempel (optional, Standard: aktuell)   |

### Optionen {#options-7}

| Option                | Beschreibung                   |
| --------------------- | ------------------------------ |
| `--json`              | Als JSON ausgeben              |
| `-u, --unified`       | Unified-Diff-Format anzeigen   |
| `--no-color`          | Farbige Ausgabe deaktivieren   |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei   |

### Beispiele {#examples-6}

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

## Voraussetzungen {#requirements}

Die Abfragebefehle (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) arbeiten gegen die Tabelle, in die `@kysera/audit` schreibt – Spalten `operation`, `changed_by` und `changed_at`, mit JSON-Nutzdaten als Text gespeichert – unter **PostgreSQL, MySQL und SQLite** (die Existenz wird per Datenbank-Introspektion geprüft, nicht über `information_schema`). Der Tabellenname folgt `plugins.audit.auditTable` aus Ihrer Konfiguration (Standard: `audit_logs`). Falls die Tabelle fehlt, erhalten Sie anstelle eines Fehlers einen kurzen Einrichtungshinweis.

Um die Tabelle einzurichten, erzeugen und führen Sie die Migration aus:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Audit-Tabellen aus Kysera-Versionen vor 0.9"}
Sehr alte Audit-Tabellen verwendeten die Spalten `action`, `user_id` und `created_at`. Die Abfragebefehle nutzen jetzt das aktuelle Plugin-Schema (`operation` / `changed_by` / `changed_at`); bei einer Legacy-Tabelle aus Versionen vor 0.9 schlagen sie mit Fehlern wegen unbekannter Spalten fehl. Migrieren Sie solche Tabellen, indem Sie die Spalten umbenennen (z. B. `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, und entsprechend `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Siehe auch {#see-also}

- [@kysera/audit](/de/docs/plugins/audit) - Audit-Plugin-Konfiguration
- [Verlaufsbefehle](/de/docs/cli/query) - Abfrage nach Zeitstempel
- [Debug-Befehle](/de/docs/cli/debug) - Fehleranalyse
