---
title: "debug"
description: "Werkzeuge für Debugging und Performance-Analyse"
slug: "/de/docs/cli/debug"
locale: "de"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Tools für das Debugging und die Performance-Analyse von SQL-Abfragen und Datenbankoperationen.

:::warning{title="Abfragen mit --query übergeben, nicht mit -q"}
Das kurze Flag `-q` wird vom globalen Quiet-Flag beansprucht, sodass `kysera debug profile -q "SELECT 1"` mit „too many arguments“ fehlschlägt. Verwenden Sie immer die Langform `--query` (wie in den folgenden Beispielen).
:::

## Befehle {#commands}

| Befehl            | Beschreibung                                              |
| ----------------- | --------------------------------------------------------- |
| `sql`             | Überwachung und Debugging von SQL-Abfragen in Echtzeit    |
| `profile`         | Query-Profiling und Performance-Analyse                   |
| `errors`          | Fehleranalyse und -diagnose                               |
| `circuit-breaker` | Status und Verwaltung des Circuit Breakers                |
| `analyzer`        | Analyse von Abfragemustern                                |

## sql {#sql}

Überwachung und Debugging von SQL-Abfragen in Echtzeit.

```bash
kysera debug sql [options]
```

### Optionen {#options}

| Option                      | Beschreibung                                             |
| --------------------------- | -------------------------------------------------------- |
| `-w, --watch`               | Watch-Modus – Abfragen in Echtzeit überwachen            |
| `-f, --filter <pattern>`    | Abfragen nach Muster filtern (Regex)                     |
| `-h, --highlight <keyword>` | Bestimmte Schlüsselwörter hervorheben                    |
| `--show-params`             | Abfrageparameter anzeigen                                |
| `--show-duration`           | Ausführungszeit der Abfrage anzeigen                     |
| `-l, --limit <n>`           | Anzahl der angezeigten Abfragen begrenzen (Standard: 50) |
| `-c, --config <path>`       | Pfad zur Konfigurationsdatei                             |

### Beispiele {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Ausgabe {#output}

Im Watch-Modus wird jede Abfrage mit folgenden Angaben angezeigt:

- Zeitstempel
- Query-ID und Status (✓ Erfolg / ✗ Fehler)
- Dauer (bei `--show-duration`)
- Zeilenanzahl
- SQL mit Syntax-Hervorhebung
- Parameter (bei `--show-params`)

Der Befehl liefert zudem zusammenfassende Statistiken:

- Häufigste Abfragemuster nach Frequenz
- Langsame Abfragen (>1s)
- Fehlgeschlagene Abfragen mit Fehlermeldungen
- Erfolgsquote, durchschnittliche Dauer, P95-Dauer

## profile {#profile}

Query-Profiling und Performance-Analyse mit statistischen Kennzahlen.

```bash
kysera debug profile [options]
```

### Optionen {#options-1}

| Option                   | Beschreibung                                              |
| ------------------------ | --------------------------------------------------------- |
| `-q, --query <sql>`      | Zu profilierende SQL-Abfrage                              |
| `-t, --table <name>`     | Abfragen für eine bestimmte Tabelle profilieren           |
| `-o, --operation <type>` | Operationstyp: select, insert, update, delete             |
| `-i, --iterations <n>`   | Anzahl der Durchläufe (Standard: 100)                     |
| `-w, --warmup <n>`       | Anzahl der Warmup-Läufe (Standard: 10)                    |
| `--show-plan`            | Ausführungsplan der Abfrage anzeigen                      |
| `--compare <query>`      | Mit einer anderen Abfrage vergleichen                     |
| `--json`                 | Ausgabe im JSON-Format                                    |
| `-c, --config <path>`    | Pfad zur Konfigurationsdatei                              |

### Beispiele {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Ausgabe {#output-1}

Die Profiling-Ergebnisse umfassen:

**Performance-Kennzahlen:**

- Durchschnittliche Dauer
- Minimale/Maximale Dauer
- P50- (Median), P95-, P99-Perzentile
- Standardabweichung

**Verteilung der Antwortzeiten:**

- Histogramm zur Darstellung der Zeitverteilung

**Ausführungsplan** (mit `--show-plan`):

- PostgreSQL: Ausgabe von EXPLAIN ANALYZE
- MySQL: Ausgabe von EXPLAIN
- SQLite: Ausgabe von EXPLAIN QUERY PLAN

**Analyse:**

- Performance-Bewertung (Exzellent/Gut/Moderat/Schlecht)
- Konsistenzbewertung auf Basis der Standardabweichung

## errors {#errors}

Fehleranalyse und -diagnose.

```bash
kysera debug errors [options]
```

### Optionen {#options-2}

| Option                   | Beschreibung                                                       |
| ------------------------ | ------------------------------------------------------------------ |
| `-s, --since <datetime>` | Fehler ab Zeitstempel anzeigen (ISO 8601)                          |
| `--until <datetime>`     | Fehler bis Zeitstempel anzeigen (ISO 8601)                         |
| `-l, --limit <n>`        | Anzahl der Ergebnisse begrenzen (Standard: 100)                    |
| `-p, --pattern <regex>`  | Fehler nach Muster filtern                                         |
| `-g, --group-by <field>` | Gruppieren nach: error, table, operation, user (Standard: error)   |
| `--show-queries`         | Fehlgeschlagene Abfragen anzeigen                                  |
| `--json`                 | Ausgabe im JSON-Format                                             |
| `-c, --config <path>`    | Pfad zur Konfigurationsdatei                                       |

### Beispiele {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Status und Verwaltung des Circuit Breakers.

```bash
kysera debug circuit-breaker [options]
```

### Optionen {#options-3}

| Option                 | Beschreibung                                              |
| ---------------------- | --------------------------------------------------------- |
| `-a, --action <type>`  | Aktion: status, reset, open, close (Standard: status)     |
| `-s, --service <name>` | Dienstname: database, cache, api                          |
| `-w, --watch`          | Watch-Modus – in Echtzeit überwachen                      |
| `--force`              | Zurücksetzen ohne Rückfrage bestätigen                    |
| `--json`               | Ausgabe im JSON-Format                                    |
| `-c, --config <path>`  | Pfad zur Konfigurationsdatei                              |

### Beispiele {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Zustände des Circuit Breakers {#circuit-breaker-states}

| Zustand     | Beschreibung                                                  |
| ----------- | ------------------------------------------------------------- |
| `CLOSED`    | Normalbetrieb, Anfragen werden durchgelassen                  |
| `OPEN`      | Circuit ist offen, Anfragen schlagen sofort fehl (Fail-Fast)  |
| `HALF_OPEN` | Testphase, ob sich der Dienst wieder erholt hat               |

Für das Zurücksetzen im nicht-interaktiven Modus oder JSON-Modus ist explizit `--force` erforderlich. Lese- und Schreibvorgänge verwenden dieselbe `--config`-Datenbank; nur ausgewählte Dienste werden geändert. Ein Erfolg wird erst gemeldet, nachdem die Persistierung abgeschlossen ist. Ein fehlender Zustand wird als leere Beobachtung gemeldet, und Verbindungs- oder Schreibfehler lassen den Befehl fehlschlagen, anstatt gesunde Standardwerte zu simulieren.

`--watch` bietet eine interaktive Statusansicht. Sie liest die ausgewählte Datenbank jeweils eine Sekunde nach jeder abgeschlossenen Aktualisierung erneut aus, sodass sich Abfragen niemals überschneiden und ein langsamer oder fehlgeschlagener Lesevorgang nicht als aktueller, gesunder Snapshot angezeigt werden kann. Strg+C oder SIGTERM beendet die Ansicht, sobald alle laufenden Lesevorgänge sauber abgeschlossen sind. JSON-Automatisierungen nutzen einzelne `--json`-Snapshots; die Kombination von JSON oder einer Mutation mit `--watch` wird bereits vor dem Verbindungsaufbau abgewiesen. Fehlerschwellenwerte und Wiederholungsintervalle werden aus dem persistierten Laufzeitzustand ausgelesen; dieser Befehl konfiguriert sie nicht.

## analyzer {#analyzer}

Query-Analyzer zur Identifizierung von Optimierungspotenzialen, Indexnutzung und Performance-Erkenntnissen.

```bash
kysera debug analyzer [options]
```

### Optionen {#options-4}

| Option                | Beschreibung                                       |
| --------------------- | -------------------------------------------------- |
| `-q, --query <sql>`   | Zu analysierende SQL-Abfrage                       |
| `-t, --table <name>`  | Abfragen für eine bestimmte Tabelle analysieren    |
| `-e, --explain`       | Ausführungsplan anzeigen                           |
| `-s, --suggestions`   | Optimierungsvorschläge anzeigen (Standard: true)   |
| `-i, --indexes`       | Indexnutzung analysieren                           |
| `--statistics`        | Tabellenstatistiken anzeigen                       |
| `--json`              | Ausgabe im JSON-Format                             |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                       |

### Beispiele {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Ausgabe {#output-2}

**Abfrageanalyse:**

- Geschätzte Kosten und Zeilenanzahl
- Indexempfehlungen
- Erkennung fehlender Indizes
- Komplexitätsbewertung der Abfrage

**Indexanalyse (mit `--indexes`):**

- Statistiken zur Indexnutzung
- Ungenutzte Indizes
- Doppelte Indizes
- Empfohlene Indizes

**Tabellenstatistiken (mit `--statistics`):**

- Zeilenanzahl
- Tabellengröße
- Indexgröße
- Durchschnittliche Zeilengröße

## Konfiguration {#configuration}

Debug-Befehle nutzen die Datenbankkonfiguration aus `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Voraussetzungen {#requirements}

Einige Debug-Funktionen erfordern eine zusätzliche Einrichtung:

### Tabelle für Query-Logging {#query-logging-table}

Für `debug sql` ohne Watch-Modus:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera-Debug-Plugin {#kysera-debug-plugin}

Um Abfragen automatisch zu protokollieren, umschließen Sie Ihre Datenbank mit `withDebug` aus `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Optional kann ein eigener `logger` übergeben werden, um die Ausgabe über Ihr eigenes Logging-System zu leiten.

## Siehe auch {#see-also}

- [Health-Befehle](/de/docs/cli/health) - Überwachung der Datenbankgesundheit
- [@kysera/debug](/de/docs/api/debug) - Debug-Plugin-API
- [@kysera/infra](/de/docs/api/infra) - Circuit Breaker und Resilienz
