---
title: "@kysera/debug"
description: "Riferimento API delle utilità di debug"
slug: "/it/docs/api/debug"
locale: "it"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Utilità di debug per Kysera: logging delle query, profilazione, formattazione SQL e analisi delle prestazioni.

## Installazione {#installation}

```bash
npm install @kysera/debug
```

## Panoramica {#overview}

**Dipendenze:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo di pacchetto"}
Questo è un **pacchetto di utilità** che fornisce funzionalità di debug e monitoraggio. Non fa parte del pattern Repository/DAL — avvolge direttamente le istanze Kysely.
:::

## Funzionalità principali {#key-features}

- **Logging delle query** - Logging automatico delle query SQL e dei tempi di esecuzione
- **Metriche sulle prestazioni** - Raccolta e analisi dei dati sulle prestazioni delle query
- **Rilevamento delle query lente** - Identificazione e segnalazione delle query lente sul database
- **Formattazione SQL** - Formattazione ed evidenziazione SQL per una migliore leggibilità
- **Profilazione delle query** - Analisi dettagliata delle prestazioni con statistiche
- **Buffer circolare** - Archiviazione delle metriche efficiente in termini di memoria

## Avvio rapido {#quick-start}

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

Avvolge un'istanza di database Kysely con funzionalità di debug.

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

:::caution{title="Dati delle query"}
`logParams: false` sopprime il logging dei parametri. Il buffer delle metriche in memoria include comunque i valori associati (bound values). Evita di esportare le metriche grezze verso log condivisi. Imposta `logQuery: false` per silenziare i log SQL ordinari e fornisci una callback `onSlowQuery` sicura se anche l'SQL delle query lente necessita di protezione.
:::

Con `logParams: true`, i valori bigint vengono registrati come stringhe decimali. I riferimenti circolari e gli hook `toJSON` che sollevano eccezioni producono `<unserializable>`. Un logger diagnostico o una callback per query lente che solleva un'eccezione o rifiuta una Promise non trasforma un'operazione su database completata in un'operazione fallita.

### Metodi di DebugDatabase {#debugdatabase-methods}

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

Profiler avanzato per un'analisi dettagliata delle prestazioni.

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

Al raggiungimento del limite, le query registrate meno recenti vengono sovrascritte (gestito da un [CircularBuffer](#circularbuffer)).

### Metodi di QueryProfiler {#queryprofiler-methods}

| Metodo                      | Restituisce       | Descrizione                                    |
| --------------------------- | ----------------- | ---------------------------------------------- |
| `record(metrics)`           | `void`            | Registra l'esecuzione di una query             |
| `getSummary()`              | `ProfilerSummary` | Ottiene le statistiche aggregate               |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Ottiene le query più lente della soglia (ms)   |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Ottiene le prime N query più lente             |
| `clear()`                   | `void`            | Cancella tutte le query registrate             |
| `count` (getter)            | `number`          | Ottiene il numero di query registrate          |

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

Il buffer circolare a dimensione fissa alla base dell'archiviazione delle metriche è esportato per l'uso autonomo. Quando è pieno, la voce più vecchia viene sovrascritta.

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

### API di CircularBuffer {#circularbuffer-api}

| Membro             | Restituisce | Descrizione                                                   |
| ------------------ | ----------- | ------------------------------------------------------------- |
| `add(item)`        | `void`      | Aggiunge un elemento, sovrascrivendo il più vecchio se pieno - O(1) |
| `getOrdered()`     | `T[]`       | Copia degli elementi in ordine cronologico - O(n)             |
| `getRaw()`         | `T[]`       | Copia degli elementi in ordine di memorizzazione - O(n)       |
| `clear()`          | `void`      | Rimuove tutti gli elementi                                    |
| `size` (getter)    | `number`    | Numero corrente di elementi                                   |
| `capacity` (getter)| `number`    | Numero massimo di elementi                                    |
| `isFull` (getter)  | `boolean`   | Indica se il buffer è alla massima capacità                   |
| `isEmpty` (getter) | `boolean`   | Indica se il buffer non contiene elementi                     |

Il costruttore solleva un'eccezione se `maxSize` non è un intero positivo.

## Funzioni di formattazione SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formatta l'SQL inserendo a capo prima delle parole chiave principali.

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

Formatta l'SQL con indentazione per le query annidate.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Rimuove gli spazi bianchi superflui.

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

Evidenzia le parole chiave SQL con codici colore ANSI per il terminale.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Esempi d'uso {#usage-examples}

### Rilevamento delle query lente {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Monitoraggio in produzione {#production-monitoring}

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

### Logger personalizzato {#custom-logger}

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

## Considerazioni sulle prestazioni {#performance-considerations}

### Gestione della memoria {#memory-management}

Il plugin di debug utilizza un **buffer circolare** per un'archiviazione efficiente delle metriche:

- Limite predefinito: 1000 metriche
- Le metriche più vecchie vengono sovrascritte automaticamente al raggiungimento del limite
- Configurabile tramite l'opzione `maxMetrics`
- **Inserimento O(1)** - nessuno spostamento o riallocazione dell'array
- **Recupero O(n)** - `getMetrics()` copia le voci in ordine cronologico (gestendo il wrap-around)
- Sovraccarico di memoria minimo - array a dimensione fissa
- Nessuna pressione sul garbage collector dovuta al ridimensionamento dell'array

### Utilizzo in produzione {#production-usage}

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
