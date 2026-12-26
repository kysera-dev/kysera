---
title: "@kysera/infra"
description: "API-Referenz für Infrastruktur-Utilities"
slug: "/de/docs/api/infra"
locale: "de"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Infrastruktur-Utilities für Kysera – Health-Monitoring, Resilienz-Patterns und Graceful Shutdown.

## Installation {#installation}

```bash
npm install @kysera/infra kysely
```

## Überblick {#overview}

**Abhängigkeiten:** @kysera/core (Peer: kysely >=0.29.0)

:::info{title="Pakettyp"}
Dies ist ein **Utility-Paket**, das Infrastruktur- und Resilienzfunktionen bereitstellt. Es ist nicht Teil des Repository-/DAL-Patterns – es arbeitet direkt mit Kysely-Instanzen.
:::

## Modulexporte {#module-exports}

Alles ist über das Paket-Root verfügbar sowie über vier Subpath-Exporte für gezielte Importe:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` wird **nur** über den Subpath `@kysera/infra/resilience` exportiert, nicht über das Paket-Root.
:::

## Hauptfunktionen {#key-features}

- **Health-Monitoring** – Prüfungen der Datenbankkonnektivität mit Latenzverfolgung
- **Retry-Logik** – Automatische Wiederholungsversuche mit exponentiellem Backoff
- **Transaktions-Retry** – Ganze Transaktionen bei Serialisierungsfehlern und Deadlocks erneut ausführen
- **Circuit Breaker** – Kaskadierende Ausfälle verhindern
- **Graceful Shutdown** – Sauberes Beenden von Datenbankverbindungen
- **Pool-Metriken** – Überwachung von Connection-Pools (`pg`, `mysql2`, `better-sqlite3`, tarn; andere Pools melden statische Platzhalter, die mit `detected: false` markiert sind)

## Schnellstart {#quick-start}

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers,
  createMetricsPool
} from '@kysera/infra'

// Create metrics-enabled pool
const metricsPool = createMetricsPool(pgPool)

// Health monitoring
const monitor = new HealthMonitor(db, { pool: metricsPool, intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') console.warn('Health issue:', result)
})

// Resilience patterns
const breaker = new CircuitBreaker(5, 60000)
const users = await breaker.execute(() => withRetry(() => db.selectFrom('users').execute()))

// Graceful shutdown
registerShutdownHandlers(db, {
  timeout: 10000,
  onShutdown: async () => monitor.stop()
})
```

## Health-Monitoring {#health-monitoring}

### Grundlegender Health-Check {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Health-Statusstufen:**

- `healthy` – Latenz < 100ms
- `degraded` – Latenz 100–500ms
- `unhealthy` – Latenz > 500ms oder Verbindung fehlgeschlagen

### Mit Pool-Metriken {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Erweiterter Health-Check {#extended-health-check}

`performHealthCheck` umschließt `checkDatabaseHealth` mit einem Optionsobjekt und einem Verbose-Modus:

```typescript
import { performHealthCheck } from '@kysera/infra'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true // Adds databaseVersion to metrics
})
```

```typescript
interface HealthCheckOptions {
  pool?: MetricsPool // Connection pool for metrics extraction
  verbose?: boolean // Include verbose information
  logger?: KyseraLogger // Custom logger
}
```

### Kontinuierliches Monitoring {#continuous-monitoring}

```typescript
import { HealthMonitor } from '@kysera/infra'

const monitor = new HealthMonitor(db, {
  pool: metricsPool,
  intervalMs: 30000
})

monitor.start(result => {
  if (result.status !== 'healthy') {
    // Send alert, log to monitoring system
  }
})

monitor.getLastCheck() // Get last result
await monitor.checkNow() // Immediate check
monitor.isRunning() // true while started
monitor.stop()
monitor.destroy() // Alias for stop() with explicit destruction semantics
```

`HealthMonitor` implementiert `Disposable` und funktioniert daher mit explizitem Ressourcenmanagement (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Datenbank-Metriken {#database-metrics}

`getMetrics` aggregiert echte Query-Statistiken aus einer Datenbank, die mit `withDebug()` aus `@kysera/debug` umschlossen ist:

```typescript standalone
import { withDebug } from '@kysera/debug'
import { getMetrics, hasDatabaseMetrics, type MetricsPool } from '@kysera/infra'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function sample(db: Kysely<Database>, pool?: MetricsPool) {
  const traced = withDebug(db, { maxMetrics: 1000, logQuery: false })
  await traced.selectFrom('users').select('id').limit(10).execute()
  if (!hasDatabaseMetrics<Database>(traced)) throw new Error('Missing metrics')
  // getMetrics is synchronous. Supply a metrics pool to include connection stats.
  const metrics = getMetrics<Database>(traced, { slowQueryThreshold: 100, pool })
  return { queries: metrics.queries, recommendations: metrics.recommendations }
}
```

:::warning
`getMetrics` funktioniert **nur** bei einer mit `withDebug` umschlossenen Datenbank – andernfalls wird ein Fehler ausgelöst. Verwenden Sie den Type-Guard `hasDatabaseMetrics(db)`, um zu prüfen, ob eine Datenbankinstanz Metriken erfasst.
:::

```typescript
interface GetMetricsOptions {
  period?: string // Time period label (informational, default: '1h')
  pool?: MetricsPool // Optional pool for connection metrics
  slowQueryThreshold?: number // Slow query threshold in ms (default: 100)
}

interface MetricsResult {
  period: string
  timestamp: string // ISO timestamp of collection
  connections?: { total: number; active: number; idle: number; max: number }
  queries?: {
    total: number
    avgDuration: number
    minDuration: number
    maxDuration: number
    p95Duration: number
    p99Duration: number
    slowCount: number
  }
  recommendations?: string[]
}
```

## Resilienz-Patterns {#resilience-patterns}

### Retry mit exponentiellem Backoff {#retry-with-exponential-backoff}

```typescript
import { withRetry, isTransientError } from '@kysera/infra'

const result = await withRetry(() => db.selectFrom('users').execute(), {
  maxAttempts: 5,
  delayMs: 500,
  backoff: true,
  onRetry: (attempt, error) => console.log(`Retry ${attempt}:`, error),
  shouldRetry: isTransientError
})
```

**Erkannte vorübergehende Fehler:**

- Netzwerk: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (Deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Wiederverwendbarer Retry-Wrapper {#reusable-retry-wrapper}

`createRetryWrapper` umschließt eine Funktion einmalig, sodass jeder Aufruf mit denselben Optionen wiederholt wird:

```typescript
import { createRetryWrapper } from '@kysera/infra'

const fetchUsers = async () => db.selectFrom('users').selectAll().execute()
const fetchUsersWithRetry = createRetryWrapper(fetchUsers, { maxAttempts: 3 })

const users = await fetchUsersWithRetry() // Retries automatically
```

<!-- doc-snippet: skip -->
```typescript
function createRetryWrapper<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  options?: RetryOptions
): (...args: TArgs) => Promise<TResult>
```

### Transaktions-Retry (Serialisierungsfehler & Deadlocks) {#transaction-retry-serialization-failures--deadlocks}

Unter der Isolationsstufe `SERIALIZABLE`/`REPEATABLE READ` – oder immer dann, wenn zwei Transaktionen in einen Deadlock geraten – bricht die Datenbank eine der Transaktionen ab und erwartet, dass die **Anwendung** sie erneut ausführt. `withTransactionRetry` führt den gesamten Callback pro Versuch in einer **neuen Transaktion** erneut aus, sodass abgebrochene Versuche keine unvollständigen Schreibvorgänge hinterlassen und Wiederholungsversuche aktuelle Daten sehen:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { withTransactionRetry } from '@kysera/infra'

interface Database { accounts: { id: number; balance: number } }

// Use integer minor units. Keep external side effects outside the retry callback.
function transfer(db: Kysely<Database>, fromId: number, toId: number, amount: number) {
  if (fromId === toId || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid transfer')
  return withTransactionRetry(db, async (trx: Transaction<Database>) => {
    const debit = await trx.updateTable('accounts')
      .where('id', '=', fromId).where('balance', '>=', amount)
      .set(eb => ({ balance: eb('balance', '-', amount) })).executeTakeFirst()
    if (debit.numUpdatedRows !== 1n) throw new Error('Account missing or balance too low')
    const credit = await trx.updateTable('accounts')
      .where('id', '=', toId)
      .set(eb => ({ balance: eb('balance', '+', amount) })).executeTakeFirst()
    if (credit.numUpdatedRows !== 1n) throw new Error('Destination missing')
    return { fromId, toId, amount }
  }, { maxAttempts: 5, onRetry: () => console.count('transaction retry') })
}
```

**Wiederholte Fehlercodes** (über den Standard `shouldRetry: isSerializationError`):

| Dialekt | Codes |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | Fehlernummer 1205 (Deadlock-Opfer) |
| SQLite | `SQLITE_BUSY` (einschließlich `SQLITE_BUSY_*`-Varianten) |

Die `cause`-Kette umschlossener Fehler wird verfolgt (bis zu 5 Ebenen).
`isSerializationError` ist bewusst **enger** gefasst als `isTransientError`: Verbindungsabbrüche sind ausgeschlossen, da eine mitten im Commit unterbrochene Transaktion möglicherweise bereits festgeschrieben wurde – eine erneute Ausführung ist dann nicht automatisch sicher.

Kysely 0.29.10 kann einen Treiberfehler als bereits festgeschrieben markieren. Sowohl `withRetry` als auch `withTransactionRetry` propagieren diesen Fehler ohne einen weiteren Versuch, auch wenn ein Wrapper einen wiederholbaren Code trägt oder ein benutzerdefiniertes `shouldRetry` `true` zurückgibt. Behalten Sie die ursprüngliche Exception in `cause`, wenn Sie Fehler umschließen. Die Prüfung kontrolliert sowohl `cause` als auch `AggregateError.errors`. Ein nicht lesbarer oder zyklischer Fehlergraph oder einer mit mehr als 32 Einträgen blockiert ebenfalls Wiederholungsversuche. Wenn das Commit-Ergebnis unbekannt ist, gleichen Sie das Ergebnis ab, bevor Sie einen weiteren Schreibvorgang absenden.

Die Standardwerte unterscheiden sich von `withRetry` dort, wo es bei Konflikten darauf ankommt:
`delayMs: 100`, `maxDelayMs: 2000` (weiterhin exponentielles Backoff + Jitter),
`maxAttempts: 3`.

Zwei Regeln für den Callback:

1. **Er muss sicher erneut ausführbar sein.** Halten Sie externe Seiteneffekte (Queue-Publishes, HTTP-Aufrufe) außerhalb des Callbacks oder gestalten Sie sie idempotent.
2. **Setzen Sie die Isolation bei Bedarf innerhalb des Callbacks** – setzen Sie `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (oder `REPEATABLE READ`) als erste Anweisung ab; jeder Retry wendet sie erneut an, da jeder Versuch eine brandneue Transaktion ist.

Funktioniert sowohl mit `Kysely<DB>` als auch mit `KyseraExecutor<DB>` – es wird lediglich `db.transaction().execute(fn)` aufgerufen, sodass ein mit Plugins umschlossener Executor seine Plugins bei jedem Versuch aktiv behält.

### Circuit Breaker {#circuit-breaker}

```typescript
import { CircuitBreaker } from '@kysera/infra'
import { CircuitBreakerError } from '@kysera/infra/resilience'

// Constructor signature 1: Simple parameters
const breaker1 = new CircuitBreaker(5, 60000) // threshold, resetTimeMs

// Constructor signature 2: Options object
const breaker2 = new CircuitBreaker({
  threshold: 5,
  resetTimeMs: 60000,
  onStateChange: (newState, oldState) => console.log(`${oldState} -> ${newState}`)
})

try {
  const result = await breaker.execute(() => db.selectFrom('users').execute())
} catch (error) {
  if (error instanceof CircuitBreakerError) {
    // Service unavailable (circuit open or testing recovery)
  }
}

// Check circuit state (synchronous reads)
if (breaker.isOpen()) {
  console.log('Circuit is open - service unavailable')
}
if (breaker.isClosed()) {
  console.log('Circuit is closed - operating normally')
}

breaker.getState() // { state: 'open', failures: 5, lastFailureTime: ..., isTestingHalfOpen: false }
await breaker.reset() // Reset to closed (async)
await breaker.forceOpen() // Force open for maintenance (async)
```

**Circuit-Zustände:**

- `closed` – Normalbetrieb
- `open` – Zu viele Fehler, Anfragen schlagen sofort fehl
- `half-open` – Wiederherstellung wird getestet, lässt eine Anfrage zu

**Nebenläufigkeitsvertrag:**
- `execute()`, `reset()` und `forceOpen()` serialisieren Zustandsübergänge über einen internen Mutex – deshalb sind sie async
- `getState()`, `isOpen()` und `isClosed()` sind synchrone Snapshot-Lesevorgänge (JavaScript ist single-threaded, daher sind Lesevorgänge atomar und benötigen keinen Mutex)
- Sicher bei Verwendung über mehrere gleichzeitige Anfragen hinweg

**CircuitBreakerError:**

`execute()` lehnt mit `CircuitBreakerError` ab, wenn der Circuit geöffnet ist (`'Circuit breaker is open'`) oder während bereits eine Half-Open-Testanfrage läuft (`'Circuit breaker is testing recovery'`). Er erweitert `DatabaseError` aus `@kysera/core` und wird ausschließlich über den Subpath `@kysera/infra/resilience` exportiert.

### Kombinierte Resilienz {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Connection-Pool-Metriken {#connection-pool-metrics}

```typescript
import { createMetricsPool, isMetricsPool } from '@kysera/infra'

// PostgreSQL
const metricsPool = createMetricsPool(pgPool)
const metrics = metricsPool.getMetrics()
// { total: 10, idle: 8, active: 2, waiting: 0 }

// Type guard
if (isMetricsPool(pool)) {
  const metrics = pool.getMetrics()
}
```

Der Pool-Typ wird bei der Erstellung einmalig erkannt. Erkannte Pools: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` und **tarn.js** (der Pool, den `MssqlDialect` von Kysely und knex verwenden – erkannt über seine öffentlichen Zähler `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn besitzt `destroy()` statt `end()`, casten Sie ihn daher beim Übergeben zu `DatabasePool`).

Jedes Ergebnis enthält ein `detected`-Flag, damit Dashboards echte Werte von Platzhaltern unterscheiden können:

- Erkannte Pools → echte Zähler mit `detected: true`
- Jeder andere Pool-Typ → statische Platzhalter `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` – behandeln Sie diese als „unbekannt“ und nicht als echte Auslastung

Hinweis für MSSQL: `MssqlDialect` von Kysely erstellt seinen tarn-Pool intern und legt ihn nicht offen. In einem typischen Kysely-MSSQL-Setup gibt es daher kein Pool-Objekt, das an `createMetricsPool` übergeben werden könnte – Sie erhalten tarn-Metriken nur dann, wenn Sie den tarn-Pool selbst erstellen oder anderweitig vorhalten.

## Graceful Shutdown {#graceful-shutdown}

### Automatische Signal-Handler {#automatic-signal-handlers}

```typescript
import { registerShutdownHandlers } from '@kysera/infra'

registerShutdownHandlers(db, {
  signals: ['SIGTERM', 'SIGINT'],
  timeout: 30000,
  onShutdown: async () => {
    await flushCache()
    monitor.stop()
  }
})
```

### Manueller Shutdown {#manual-shutdown}

```typescript
import { gracefulShutdown, shutdownDatabase } from '@kysera/infra'

// With cleanup
await gracefulShutdown(db, {
  timeout: 10000,
  onShutdown: async () => console.log('Cleanup...')
})

// Simple
await shutdownDatabase(db)
```

### Shutdown-Controller {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Drain-Semantik {#drain-semantics}

Was `gracefulShutdown` tatsächlich tut: Es führt Ihren `onShutdown`-Hook aus, ruft dann `db.destroy()` auf und lässt das Ganze gegen `timeout` laufen. Das Drain-Verhalten stammt daher vom `destroy` des **Treibers**, nicht von Kysera:

- **Laufende Queries: gedraint, nicht abgebrochen.** Beim `pg`-Treiber ist `destroy()` gleichbedeutend mit `pool.end()`, das auf die Rückgabe ausgecheckter Verbindungen wartet – eine bereits laufende Query wird normal abgeschlossen, und der Shutdown wird erst aufgelöst, nachdem sie beendet ist (durch einen Integrationstest gegen ein echtes PostgreSQL abgesichert). `pool.end()` von `mysql2` verhält sich genauso.
- **Neue Arbeit: NICHT blockiert.** Nichts hindert anderen Code daran, während des laufenden Shutdowns weitere Queries abzusetzen; Queries, die das Zeitfenster verpassen, schlagen mit „driver has already been destroyed“ fehl. `isShuttingDown()` auf dem Controller ist ein Flag, das Sie prüfen können, kein Gate.
- **Bei Timeout: abgelehnt, nicht abgebrochen.** Dauert das Draining länger als `timeout`, lehnt `gracefulShutdown` ab – `db.destroy()` läuft jedoch im Hintergrund weiter (ein Promise-Race kann es nicht abbrechen).

Das Pattern für einen sauberen Drain lautet: **Annahme stoppen → laufende Arbeit abwarten → Pool herunterfahren**:

```typescript standalone
import { gracefulShutdown } from '@kysera/infra'
import type { Kysely } from 'kysely'
import type { Server } from 'node:http'

function installShutdown<DB>(server: Server, drainJobs: () => Promise<void>, db: Kysely<DB>) {
  process.once('SIGTERM', () => {
    server.close(async error => {
      try {
        if (error) throw error
        await drainJobs()
        await gracefulShutdown<DB>(db, { timeout: 30000 })
      } catch (failure) {
        console.error('Shutdown failed', failure)
        process.exitCode = 1
      }
    })
  })
}
```

## API-Referenz {#api-reference}

### Health-Typen {#health-types}

```typescript
type HealthStatus = 'healthy' | 'degraded' | 'unhealthy'

interface HealthCheckResult {
  status: HealthStatus
  checks: HealthCheck[]
  errors?: string[]
  metrics?: HealthMetrics
  timestamp: Date
}

interface HealthCheckOptions {
  pool?: MetricsPool
  verbose?: boolean
  logger?: KyseraLogger
}

interface HealthMonitorOptions {
  pool?: MetricsPool
  intervalMs?: number // Default: 30000
  logger?: KyseraLogger
}
```

Siehe [Datenbank-Metriken](#database-metrics) für `GetMetricsOptions`, `MetricsResult` und den Type-Guard `hasDatabaseMetrics`.

### Resilienz-Typen {#resilience-types}

<!-- doc-snippet: skip -->
```typescript
interface RetryOptions {
  maxAttempts?: number // Default: 3
  delayMs?: number // Default: 1000
  maxDelayMs?: number // Default: 30000 (caps exponential backoff)
  backoff?: boolean // Default: true
  jitterFactor?: number // Default: 0.25 (prevents thundering herd)
  shouldRetry?: (error: unknown) => boolean
  onRetry?: (attempt: number, error: unknown) => void
}

// Same shape as RetryOptions; withTransactionRetry defaults differ:
// shouldRetry → isSerializationError, delayMs → 100, maxDelayMs → 2000
type TransactionRetryOptions = RetryOptions

// Anything that can start transactions: Kysely<DB>, KyseraExecutor<DB>,
// or a structural test double. TRX is what the callback receives
// (Transaction<DB> for both Kysely and KyseraExecutor).
interface RetryableTransactionSource<TRX> {
  transaction(): {
    execute<T>(callback: (trx: TRX) => Promise<T>): Promise<T>
  }
}

function withTransactionRetry<TRX, T>(
  db: RetryableTransactionSource<TRX>,
  fn: (trx: TRX) => Promise<T>,
  options?: TransactionRetryOptions
): Promise<T>

// True for pg 40001/40P01, mysql 1213/1205, mssql 1205, SQLITE_BUSY*
// (follows the error `cause` chain up to 5 levels)
function isSerializationError(error: unknown): boolean

type CircuitState = 'closed' | 'open' | 'half-open'

interface CircuitBreakerOptions {
  threshold?: number // Default: 5
  resetTimeMs?: number // Default: 60000
  onStateChange?: (newState: CircuitState, previousState: CircuitState) => void
}

interface CircuitBreakerState {
  state: CircuitState
  failures: number
  lastFailureTime: number | undefined
  isTestingHalfOpen: boolean // True while a half-open test request is in flight
}
```

### Klasse CircuitBreaker {#circuitbreaker-class}

<!-- doc-snippet: skip -->
```typescript
class CircuitBreaker {
  // Constructor signatures
  constructor(threshold?: number, resetTimeMs?: number)
  constructor(options?: CircuitBreakerOptions)

  // Execute a function with circuit breaker protection
  execute<T>(fn: () => Promise<T>): Promise<T>

  // Synchronous state reads (atomic snapshots, no mutex needed)
  getState(): CircuitBreakerState
  isOpen(): boolean // Check if circuit is open
  isClosed(): boolean // Check if circuit is closed

  // Async state transitions (serialized through internal mutex)
  reset(): Promise<void> // Reset to closed state
  forceOpen(): Promise<void> // Force circuit open
}

// Thrown when execute() rejects a request (circuit open or half-open test in flight).
// Exported only from '@kysera/infra/resilience'.
class CircuitBreakerError extends DatabaseError {
  name: 'CircuitBreakerError'
}
```

### Pool-Typen {#pool-types}

```typescript
interface PoolMetrics {
  total: number
  idle: number
  active: number
  waiting: number
  // Always set by createMetricsPool: true for recognized pools
  // (pg, mysql2, better-sqlite3, tarn), false for placeholder numbers.
  // Optional only for backward compatibility with pre-0.9.x literals.
  detected?: boolean
}

interface MetricsPool extends DatabasePool {
  getMetrics(): PoolMetrics
}
```

### Shutdown-Typen {#shutdown-types}

```typescript
interface ShutdownOptions {
  timeout?: number // Default: 30000
  onShutdown?: () => void | Promise<void>
  logger?: KyseraLogger
}

interface RegisterShutdownOptions extends ShutdownOptions {
  signals?: NodeJS.Signals[] // Default: ['SIGTERM', 'SIGINT']
}
```

## Best Practices {#best-practices}

1. **Verwenden Sie in der Produktion immer Health-Monitoring**
2. **Kombinieren Sie Retry und Circuit Breaker** für maximale Resilienz
3. **Legen Sie passende Timeouts fest**, die Ihrem SLA entsprechen
4. **Überwachen Sie Pool-Metriken**, um eine Erschöpfung der Verbindungen zu erkennen
5. **Registrieren Sie Shutdown-Handler frühzeitig**, um Ressourcenlecks zu vermeiden
