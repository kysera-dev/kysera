---
title: "@kysera/infra"
description: "Riferimento API per le utilità di infrastruttura"
slug: "/it/docs/api/infra"
locale: "it"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Utilità di infrastruttura per Kysera: monitoraggio dello stato di salute, pattern di resilienza e arresto controllato (graceful shutdown).

## Installazione {#installation}

```bash
npm install @kysera/infra kysely
```

## Panoramica {#overview}

**Dipendenze:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo di pacchetto"}
Questo è un **pacchetto di utilità** che fornisce funzionalità di infrastruttura e resilienza. Non fa parte del pattern Repository/DAL: funziona direttamente con le istanze di Kysely.
:::

## Esportazioni del modulo {#module-exports}

Tutto è disponibile dalla radice del pacchetto, oltre a quattro esportazioni di sottopercorsi per importazioni mirate:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` viene esportato **solo** dal sottopercorso `@kysera/infra/resilience`, non dalla radice del pacchetto.
:::

## Funzionalità principali {#key-features}

- **Monitoraggio dello stato** - Verifiche della connettività al database con tracciamento della latenza
- **Logica di retry** - Tentativi automatici con backoff esponenziale
- **Retry delle transazioni** - Riesecuzione di intere transazioni in caso di errori di serializzazione e deadlock
- **Circuit Breaker** - Prevenzione dei guasti a cascata
- **Arresto controllato (Graceful Shutdown)** - Chiusura pulita delle connessioni al database
- **Metriche del pool** - Monitoraggio del pool di connessioni (`pg`, `mysql2`, `better-sqlite3`, tarn; altri pool restituiscono segnaposto statici contrassegnati con `detected: false`)

## Avvio rapido {#quick-start}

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

## Monitoraggio dello stato {#health-monitoring}

### Controllo dello stato di base {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Livelli di stato di salute:**

- `healthy` - Latenza < 100ms
- `degraded` - Latenza 100-500ms
- `unhealthy` - Latenza > 500ms o connessione non riuscita

### Con metriche del pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Controllo dello stato esteso {#extended-health-check}

`performHealthCheck` incapsula `checkDatabaseHealth` con un oggetto di opzioni e una modalità dettagliata:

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

### Monitoraggio continuo {#continuous-monitoring}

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

`HealthMonitor` implementa `Disposable`, quindi funziona con la gestione esplicita delle risorse (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Metriche del database {#database-metrics}

`getMetrics` aggrega statistiche reali sulle query da un database incapsulato con `withDebug()` da `@kysera/debug`:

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
`getMetrics` funziona **solo** su un database incapsulato con `withDebug`, altrimenti genera un errore. Usa il type guard `hasDatabaseMetrics(db)` per verificare se un'istanza di database traccia le metriche.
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

## Pattern di resilienza {#resilience-patterns}

### Retry con backoff esponenziale {#retry-with-exponential-backoff}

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

**Errori transitori riconosciuti:**

- Rete: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Wrapper di retry riutilizzabile {#reusable-retry-wrapper}

`createRetryWrapper` incapsula una funzione una sola volta in modo che ogni chiamata riprovi con le stesse opzioni:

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

### Retry delle transazioni (errori di serializzazione e deadlock) {#transaction-retry-serialization-failures--deadlocks}

Con isolamento `SERIALIZABLE`/`REPEATABLE READ` — oppure ogni volta che due
transazioni entrano in deadlock — il database annulla una di esse e si aspetta che
l'**applicazione** la riesegua. `withTransactionRetry` riesegue l'intera
callback in una **nuova transazione** per ogni tentativo, così i tentativi annullati non lasciano
scritture parziali e i nuovi tentativi vedono i dati aggiornati:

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

**Codici di errore ritentati** (tramite il valore predefinito `shouldRetry: isSerializationError`):

| Dialetto | Codici |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | numero errore 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (incluse le varianti `SQLITE_BUSY_*`) |

La catena `cause` degli errori incapsulati viene seguita (fino a 5 livelli).
`isSerializationError` è intenzionalmente **più restrittivo** rispetto a `isTransientError`:
le cadute di connessione sono escluse perché una transazione interrotta a metà commit
potrebbe essere già stata confermata — rieseguirla non è automaticamente sicuro.

Kysely 0.29.10 può contrassegnare un errore del driver come già confermato (committed). Sia
`withRetry` che `withTransactionRetry` propagano tale errore senza effettuare un altro
tentativo, anche quando un wrapper contiene un codice ritentabile o una funzione personalizzata
`shouldRetry` restituisce true. Mantieni l'eccezione originale in `cause` quando
incapsuli gli errori. La protezione controlla sia `cause` che `AggregateError.errors`.
Anche un grafo degli errori illeggibile o ciclico, o uno che supera le 32 voci,
blocca i nuovi tentativi. Se l'esito del commit è sconosciuto, riconcilia il risultato
prima di inviare un'altra scrittura.

I valori predefiniti differiscono da `withRetry` dove conta per i conflitti:
`delayMs: 100`, `maxDelayMs: 2000` (sempre backoff esponenziale + jitter),
`maxAttempts: 3`.

Due regole per la callback:

1. **Deve poter essere rieseguita in sicurezza.** Mantieni gli effetti collaterali esterni (pubblicazioni
   su code, chiamate HTTP) al di fuori della callback oppure rendili idempotenti.
2. **Imposta l'isolamento dentro la callback se necessario** — esegui
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (o `REPEATABLE READ`) come
   prima istruzione; ogni nuovo tentativo la riapplica perché ogni tentativo è una
   transazione completamente nuova.

Funziona sia con `Kysely<DB>` che con `KyseraExecutor<DB>` — chiama solo
`db.transaction().execute(fn)`, quindi un executor incapsulato da plugin mantiene i suoi
plugin attivi all'interno di ogni tentativo.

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

**Stati del circuito:**

- `closed` - Funzionamento normale
- `open` - Troppi errori, le richieste falliscono immediatamente
- `half-open` - Verifica del ripristino, consente una richiesta

**Contratto di concorrenza:**
- `execute()`, `reset()` e `forceOpen()` serializzano le transizioni di stato tramite un mutex interno: per questo sono asincroni
- `getState()`, `isOpen()` e `isClosed()` sono letture sincrone di istantanee (JavaScript è single-threaded, quindi le letture sono atomiche e non necessitano di mutex)
- Sicuro da usare tra più richieste concorrenti

**CircuitBreakerError:**

`execute()` rifiuta la promessa con `CircuitBreakerError` quando il circuito è aperto (`'Circuit breaker is open'`) o mentre è già in corso una richiesta di test in stato half-open (`'Circuit breaker is testing recovery'`). Estende `DatabaseError` di `@kysera/core` ed è esportato solo dal sottopercorso `@kysera/infra/resilience`.

### Resilienza combinata {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Metriche del pool di connessioni {#connection-pool-metrics}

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

Il tipo di pool viene rilevato una sola volta alla creazione. Pool riconosciuti: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` e **tarn.js** (il pool usato da `MssqlDialect` di kysely e da knex — rilevato tramite i suoi contatori pubblici `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn ha `destroy()` invece di `end()`, quindi effettua un cast a `DatabasePool` quando lo passi).

Ogni risultato include un flag `detected` affinché le dashboard possano distinguere i dati reali dai segnaposto:

- Pool riconosciuti → contatori reali con `detected: true`
- Qualsiasi altro tipo di pool → segnaposto statici `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — trattali come "sconosciuto", non come utilizzo reale

Nota per MSSQL: `MssqlDialect` di kysely costruisce internamente il proprio pool tarn e non lo espone, quindi in una configurazione tipica di kysely per MSSQL non esiste un oggetto pool da passare a `createMetricsPool` — ottieni le metriche tarn solo quando costruisci o detieni tu stesso il pool tarn.

## Arresto controllato (Graceful Shutdown) {#graceful-shutdown}

### Gestori automatici dei segnali {#automatic-signal-handlers}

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

### Arresto manuale {#manual-shutdown}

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

### Controller di arresto {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Semantica di svuotamento (drain) {#drain-semantics}

Cosa fa effettivamente `gracefulShutdown`: esegue il tuo hook `onShutdown`, quindi chiama
`db.destroy()`, mettendo l'intera operazione in competizione (race) con `timeout`. Il comportamento di svuotamento
deriva quindi dal metodo destroy del **driver**, non da Kysera:

- **Query in corso: svuotate, non interrotte bruscamente.** Con il driver `pg`,
  `destroy()` corrisponde a `pool.end()`, che attende che le connessioni in uso vengano
  restituite — una query già in esecuzione si completa normalmente e l'arresto si risolve
  al suo termine (verificato da un test di integrazione su PostgreSQL live).
  `pool.end()` di `mysql2` si comporta allo stesso modo.
- **Nuovo lavoro: NON bloccato.** Nulla impedisce ad altro codice di inviare query
  mentre l'arresto è in corso; le query che arrivano fuori tempo falliscono con
  "driver has already been destroyed". `isShuttingDown()` sul controller
  è un flag che puoi controllare, non un blocco automatico.
- **In caso di timeout: rifiutato, non annullato.** Se lo svuotamento richiede più tempo di
  `timeout`, `gracefulShutdown` rifiuta la promessa — ma `db.destroy()` continua a essere eseguito in
  background (una `Promise.race` non può annullarlo).

Il pattern per uno svuotamento pulito è: **ferma l'accettazione → attendi il lavoro in corso →
chiudi il pool**:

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

## Riferimento API {#api-reference}

### Tipi per il monitoraggio dello stato {#health-types}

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

Consulta [Metriche del database](#database-metrics) per `GetMetricsOptions`, `MetricsResult` e il type guard `hasDatabaseMetrics`.

### Tipi per la resilienza {#resilience-types}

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

### Classe CircuitBreaker {#circuitbreaker-class}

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

### Tipi per il pool {#pool-types}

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

### Tipi per l'arresto {#shutdown-types}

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

## Best practice {#best-practices}

1. **Usa sempre il monitoraggio dello stato in produzione**
2. **Combina retry e circuit breaker** per la massima resilienza
3. **Imposta timeout appropriati** in linea con il tuo SLA
4. **Monitora le metriche del pool** per individuare l'esaurimento delle connessioni
5. **Registra i gestori di arresto in anticipo** per prevenire perdite di risorse
