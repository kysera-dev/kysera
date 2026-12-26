---
title: "@kysera/debug"
description: "API-Referenz für die Debug-Hilfsfunktionen"
slug: "/de/docs/api/debug"
locale: "de"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Debug-Hilfsfunktionen für Kysera – Query-Logging, Profiling, SQL-Formatierung und Performance-Analyse.

## Installation {#installation}

```bash
npm install @kysera/debug
```

## Überblick {#overview}

**Abhängigkeiten:** `@kysera/core` (Peer: `kysely >=0.29.0`)

:::info{title="Pakettyp"}
Dies ist ein **Hilfspaket**, das Debug- und Monitoring-Funktionen bereitstellt. Es ist nicht Teil des Repository-/DAL-Patterns – es umschließt Kysely-Instanzen direkt.
:::

## Hauptfunktionen {#key-features}

- **Query-Logging** – Automatisches Protokollieren von SQL-Abfragen und Ausführungszeiten
- **Performance-Metriken** – Erfassen und Analysieren von Abfrage-Performancedaten
- **Erkennung langsamer Abfragen** – Identifizieren und Melden langsamer Datenbankabfragen
- **SQL-Formatierung** – Formatieren und Hervorheben von SQL für bessere Lesbarkeit
- **Query-Profiling** – Detaillierte Performance-Analyse mit Statistiken
- **Ringpuffer** – Speichereffiziente Speicherung von Metriken

## Schnellstart {#quick-start}

```typescript
import { Kysely } from 'kysely'
import { withDebug } from '@kysera/debug'

// Wrap your database with debug capabilities
const debugDb = withDebug(db)

// Execute queries - they're automatically logged and timed
await debugDb.selectFrom('users').selectAll().execute()

// Get collected metrics
const metrics = debugDb.getMetrics()
console.log(`Executed ${metrics.length} queries`)
```

## withDebug() {#withdebug}

Umschließt eine Kysely-Datenbankinstanz mit Debug-Funktionen.

```typescript
const debugDb = withDebug(db, {
  logQuery: true,
  logParams: true,
  slowQueryThreshold: 100,
  maxMetrics: 1000,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query detected: ${duration}ms`)
  }
})
```

### DebugOptions {#debugoptions}

```typescript
interface DebugOptions {
  logQuery?: boolean // Log query SQL (default: true)
  logParams?: boolean // Log query parameters (default: false)
  slowQueryThreshold?: number // Threshold in ms (default: 100)
  onSlowQuery?: (sql: string, duration: number) => void
  logger?: KyseraLogger // Custom logger
  maxMetrics?: number // Max metrics in buffer (default: 1000)
}
```

:::caution{title="Abfragedaten"}
`logParams: false` unterdrückt das Protokollieren von Parametern. Der In-Memory-Metrikpuffer enthält dennoch die gebundenen Werte. Vermeiden Sie den Export von Rohmetriken in gemeinsam genutzte Logs. Setzen Sie `logQuery: false`, um reguläre SQL-Logs stummzuschalten, und übergeben Sie einen sicheren `onSlowQuery`-Callback, falls auch das SQL langsamer Abfragen geschützt werden muss.
:::

Bei `logParams: true` werden `bigint`-Werte als Dezimalstrings protokolliert. Zyklen und fehlerwerfende `toJSON`-Hooks erzeugen `<unserializable>`. Ein Diagnose-Logger oder ein Callback für langsame Abfragen, der einen Fehler wirft oder ablehnt, macht aus einer abgeschlossenen Datenbankoperation keine fehlgeschlagene Operation.

### DebugDatabase-Methoden {#debugdatabase-methods}

```typescript
interface DebugDatabase<DB> extends Kysely<DB> {
  getMetrics(): QueryMetrics[] // Get all collected metrics
  clearMetrics(): void // Clear collected metrics
}
```

### QueryMetrics {#querymetrics}

```typescript
interface QueryMetrics {
  sql: string // SQL query string
  params?: unknown[] // Query parameters
  duration: number // Execution time in ms
  timestamp: number // When query was executed
}
```

## QueryProfiler {#queryprofiler}

Erweiterter Profiler für detaillierte Performance-Analysen.

```typescript standalone
import { QueryProfiler } from '@kysera/debug'

const profiler = new QueryProfiler({ maxQueries: 500 })

// Record queries
profiler.record({
  sql: 'SELECT * FROM users WHERE id = $1',
  params: [123],
  duration: 10.5,
  timestamp: Date.now()
})

// Get summary
const summary = profiler.getSummary()
console.log(`Total: ${summary.totalQueries}`)
console.log(`Average: ${summary.averageDuration.toFixed(2)}ms`)
console.log(`Slowest: ${summary.slowestQuery?.duration.toFixed(2)}ms`)

// Get slow queries
const slowQueries = profiler.getSlowQueries(50)

// Get top 10 slowest
const top10 = profiler.getSlowestQueries(10)

// Get count of recorded queries
console.log(`Recorded: ${profiler.count} queries`)

// Clear all recorded queries
profiler.clear()
```

### ProfilerOptions {#profileroptions}

```typescript
interface ProfilerOptions {
  maxQueries?: number // Max queries kept in memory (default: 1000)
}
```

Wenn das Limit erreicht ist, werden die ältesten aufgezeichneten Abfragen überschrieben (gestützt durch einen [CircularBuffer](#circularbuffer)).

### QueryProfiler-Methoden {#queryprofiler-methods}

| Methode                     | Rückgabewert      | Beschreibung                                                |
| --------------------------- | ----------------- | ----------------------------------------------------------- |
| `record(metrics)`           | `void`            | Eine Abfrageausführung aufzeichnen                          |
| `getSummary()`              | `ProfilerSummary` | Aggregierte Statistiken abrufen                             |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Abfragen abrufen, die langsamer als der Schwellenwert (ms) sind |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Die N langsamsten Abfragen abrufen                          |
| `clear()`                   | `void`            | Alle aufgezeichneten Abfragen löschen                       |
| `count` (Getter)            | `number`          | Anzahl der aufgezeichneten Abfragen abrufen                 |

### ProfilerSummary {#profilersummary}

```typescript
interface ProfilerSummary {
  totalQueries: number
  totalDuration: number
  averageDuration: number
  slowestQuery: QueryMetrics | null
  fastestQuery: QueryMetrics | null
  queries: QueryMetrics[]
}
```

## CircularBuffer {#circularbuffer}

Der Ringpuffer fester Größe, der als Speicher für die Metriken dient, wird für die eigenständige Nutzung exportiert. Ist er voll, wird der älteste Eintrag überschrieben.

```typescript standalone
import { CircularBuffer } from '@kysera/debug'

const buffer = new CircularBuffer<number>(3)

buffer.add(1)
buffer.add(2)
buffer.add(3)
buffer.add(4) // Overwrites oldest (1)

buffer.getOrdered() // [2, 3, 4] - chronological order
buffer.getRaw() // Storage order (not chronological)
buffer.size // 3 (current item count)
buffer.capacity // 3 (maximum size)
buffer.isFull // true
buffer.isEmpty // false
buffer.clear() // Remove all items
```

### CircularBuffer-API {#circularbuffer-api}

| Element            | Rückgabewert | Beschreibung                                                              |
| ------------------ | ------------ | ------------------------------------------------------------------------- |
| `add(item)`        | `void`       | Ein Element hinzufügen; überschreibt das älteste, wenn voll – O(1)        |
| `getOrdered()`     | `T[]`        | Kopie der Elemente in chronologischer Reihenfolge – O(n)                  |
| `getRaw()`         | `T[]`        | Kopie der Elemente in Speicherreihenfolge – O(n)                          |
| `clear()`          | `void`       | Alle Elemente entfernen                                                   |
| `size` (Getter)    | `number`     | Aktuelle Anzahl der Elemente                                              |
| `capacity` (Getter)| `number`     | Maximale Anzahl der Elemente                                              |
| `isFull` (Getter)  | `boolean`    | Gibt an, ob der Puffer seine Kapazität erreicht hat                       |
| `isEmpty` (Getter) | `boolean`    | Gibt an, ob der Puffer leer ist                                           |

Der Konstruktor wirft einen Fehler, wenn `maxSize` keine positive Ganzzahl ist.

## SQL-Formatierungsfunktionen {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formatiert SQL mit Zeilenumbrüchen vor wichtigen Schlüsselwörtern.

```typescript standalone
import { formatSQL } from '@kysera/debug'

const sql = 'SELECT id, name FROM users WHERE active = true ORDER BY name'
console.log(formatSQL(sql))
// SELECT id, name
// FROM users
// WHERE active = true
// ORDER BY name
```

### formatSQLPretty() {#formatsqlpretty}

Formatiert SQL mit Einrückung für verschachtelte Abfragen.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Entfernt unnötige Leerzeichen.

```typescript standalone
import { minifySQL } from '@kysera/debug'

const sql = `
  SELECT id, name
  FROM users
`
console.log(minifySQL(sql))
// SELECT id, name FROM users
```

### highlightSQL() {#highlightsql}

Hebt SQL-Schlüsselwörter mit ANSI-Farbcodes für das Terminal hervor.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Anwendungsbeispiele {#usage-examples}

### Erkennung langsamer Abfragen {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Produktions-Monitoring {#production-monitoring}

```typescript
const debugDb = withDebug(db, {
  logQuery: false, // Don't log in production
  slowQueryThreshold: 200,
  maxMetrics: 100,
  onSlowQuery: (sql, duration) => {
    apm.recordTransaction({
      type: 'db.query',
      duration,
      metadata: { sql }
    })

    if (duration > 1000) {
      alerting.critical('Query exceeded 1 second', { sql, duration })
    }
  }
})

// Periodic metrics reporting
setInterval(() => {
  const metrics = debugDb.getMetrics()
  if (metrics.length > 0) {
    const avgDuration = metrics.reduce((sum, m) => sum + m.duration, 0) / metrics.length
    monitoring.gauge('db.query.avg_duration', avgDuration)
    debugDb.clearMetrics()
  }
}, 60000)
```

### Benutzerdefinierter Logger {#custom-logger}

```typescript
import type { KyseraLogger } from '@kysera/core'

const customLogger: KyseraLogger = {
  trace: message => loggingService.trace('db-query', message),
  debug: message => loggingService.debug('db-query', message),
  info: message => loggingService.info('db-query', message),
  warn: message => loggingService.warn('db-query', message),
  error: message => loggingService.error('db-query', message),
  fatal: message => loggingService.fatal('db-query', message)
}

const debugDb = withDebug(db, { logger: customLogger })
```

## Überlegungen zur Performance {#performance-considerations}

### Speicherverwaltung {#memory-management}

Das Debug-Plugin verwendet einen **Ringpuffer** für eine effiziente Speicherung von Metriken:

- Standardlimit: 1000 Metriken
- Älteste Metriken werden automatisch überschrieben, sobald das Limit erreicht ist
- Konfigurierbar über die Option `maxMetrics`
- **O(1)-Einfügen** – kein Verschieben oder Neuzuweisen von Arrays
- **O(n)-Abruf** – `getMetrics()` kopiert Einträge in chronologischer Reihenfolge (inklusive Umbruchbehandlung)
- Minimaler Speicher-Overhead – Array fester Größe
- Kein Garbage-Collection-Druck durch Größenänderungen von Arrays

### Einsatz in der Produktion {#production-usage}

<!-- doc-snippet: skip -->
```typescript
// Disable verbose logging
const debugDb = withDebug(db, {
  logQuery: false,
  logParams: false
})

// Use slow query detection only
const debugDb = withDebug(db, {
  logQuery: false,
  slowQueryThreshold: 500,
  onSlowQuery: (sql, duration) => monitoring.recordSlowQuery({ sql, duration })
})

// Smaller buffer for production
const debugDb = withDebug(db, {
  maxMetrics: 100
})
```
