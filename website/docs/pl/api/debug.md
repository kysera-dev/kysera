---
title: "@kysera/debug"
description: "Dokumentacja API narzędzi debugowania"
slug: "/pl/docs/api/debug"
locale: "pl"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Narzędzia debugowania dla Kysera — logowanie zapytań, profilowanie, formatowanie SQL i analiza wydajności.

## Instalacja {#installation}

```bash
npm install @kysera/debug
```

## Przegląd {#overview}

**Zależności:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Typ pakietu"}
To jest **pakiet narzędziowy** zapewniający funkcje debugowania i monitorowania. Nie jest częścią wzorca Repository/DAL — opakowuje bezpośrednio instancje Kysely.
:::

## Główne funkcje {#key-features}

- **Logowanie zapytań** - Automatyczne logowanie zapytań SQL i czasów wykonania
- **Metryki wydajności** - Zbieranie i analiza danych o wydajności zapytań
- **Wykrywanie wolnych zapytań** - Identyfikowanie wolnych zapytań do bazy danych i powiadamianie o nich
- **Formatowanie SQL** - Formatowanie i podświetlanie składni SQL dla lepszej czytelności
- **Profilowanie zapytań** - Szczegółowa analiza wydajności ze statystykami
- **Bufor cykliczny** - Pamięciooszczędne przechowywanie metryk

## Szybki start {#quick-start}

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

Opakowuje instancję bazy danych Kysely w możliwości debugowania.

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

:::caution{title="Dane zapytań"}
`logParams: false` wyłącza logowanie parametrów. Bufor metryk w pamięci nadal zawiera powiązane wartości. Unikaj eksportowania surowych metryk do współdzielonych logów. Ustaw `logQuery: false`, aby wyciszyć zwykłe logi SQL, i przekaż bezpieczne wywołanie zwrotne `onSlowQuery`, jeśli zapytania SQL wolnych zapytań również wymagają ochrony.
:::

Gdy `logParams: true`, wartości bigint są logowane jako ciągi dziesiętne. Cykle oraz rzucające wyjątki hooki `toJSON` dają w wyniku `<unserializable>`. Logger diagnostyczny lub wywołanie zwrotne dla wolnych zapytań, które rzuci wyjątek lub odrzuci obietnicę, nie zamienia zakończonej powodzeniem operacji bazodanowej w nieudaną.

### Metody DebugDatabase {#debugdatabase-methods}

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

Zaawansowany profiler do szczegółowej analizy wydajności.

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

Po osiągnięciu limitu najstarsze zarejestrowane zapytania są nadpisywane (w oparciu o [CircularBuffer](#circularbuffer)).

### Metody QueryProfiler {#queryprofiler-methods}

| Metoda                      | Zwraca            | Opis                                       |
| --------------------------- | ----------------- | ------------------------------------------ |
| `record(metrics)`           | `void`            | Rejestruje wykonanie zapytania             |
| `getSummary()`              | `ProfilerSummary` | Zwraca zagregowane statystyki              |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Zwraca zapytania wolniejsze niż próg (ms) |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Zwraca N najwolniejszych zapytań           |
| `clear()`                   | `void`            | Czyści wszystkie zarejestrowane zapytania  |
| `count` (getter)            | `number`          | Zwraca liczbę zarejestrowanych zapytań     |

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

Bufor pierścieniowy o stałym rozmiarze, obsługujący przechowywanie metryk, jest eksportowany do samodzielnego użycia. Po zapełnieniu najstarszy wpis jest nadpisywany.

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

### API CircularBuffer {#circularbuffer-api}

| Składnik           | Zwraca    | Opis                                                       |
| ------------------ | --------- | ---------------------------------------------------------- |
| `add(item)`        | `void`    | Dodaje element, nadpisując najstarszy po zapełnieniu - O(1)|
| `getOrdered()`     | `T[]`     | Kopia elementów w kolejności chronologicznej - O(n)        |
| `getRaw()`         | `T[]`     | Kopia elementów w kolejności przechowywania - O(n)         |
| `clear()`          | `void`    | Usuwa wszystkie elementy                                   |
| `size` (getter)    | `number`  | Bieżąca liczba elementów                                   |
| `capacity` (getter)| `number`  | Maksymalna liczba elementów                                |
| `isFull` (getter)  | `boolean` | Czy bufor osiągnął pełną pojemność                         |
| `isEmpty` (getter) | `boolean` | Czy bufor nie zawiera elementów                            |

Konstruktor rzuca wyjątek, jeśli `maxSize` nie jest dodatnią liczbą całkowitą.

## Funkcje formatowania SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formatuje SQL ze znakami nowej linii przed głównymi słowami kluczowymi.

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

Formatuje SQL z wcięciami dla zagnieżdżonych zapytań.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Usuwa zbędne białe znaki.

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

Podświetla słowa kluczowe SQL kodami kolorów ANSI dla terminala.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Przykłady użycia {#usage-examples}

### Wykrywanie wolnych zapytań {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Monitorowanie produkcyjne {#production-monitoring}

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

### Własny logger {#custom-logger}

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

## Kwestie wydajnościowe {#performance-considerations}

### Zarządzanie pamięcią {#memory-management}

Wtyczka debugowania używa **bufora cyklicznego** do wydajnego przechowywania metryk:

- Domyślny limit: 1000 metryk
- Najstarsze metryki są automatycznie nadpisywane po osiągnięciu limitu
- Konfiguracja za pomocą opcji `maxMetrics`
- **Wstawianie w czasie O(1)** - bez przesuwania ani realokacji tablicy
- **Pobieranie w czasie O(n)** - `getMetrics()` kopiuje wpisy w kolejności chronologicznej (z uwzględnieniem zawijania bufora)
- Minimalny narzut pamięciowy - tablica o stałym rozmiarze
- Brak obciążenia garbage collectora zmianą rozmiaru tablicy

### Użycie produkcyjne {#production-usage}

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
