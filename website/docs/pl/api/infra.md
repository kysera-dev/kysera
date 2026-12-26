---
title: "@kysera/infra"
description: "Dokumentacja API narzędzi infrastrukturalnych"
slug: "/pl/docs/api/infra"
locale: "pl"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Narzędzia infrastrukturalne dla Kysera — monitorowanie stanu, wzorce odporności i kontrolowane zamykanie.

## Instalacja {#installation}

```bash
npm install @kysera/infra kysely
```

## Przegląd {#overview}

**Zależności:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Typ pakietu"}
To jest **pakiet narzędziowy** zapewniający funkcje infrastrukturalne i odpornościowe. Nie jest częścią wzorca Repository/DAL — działa bezpośrednio z instancjami Kysely.
:::

## Eksporty modułów {#module-exports}

Wszystko jest dostępne z głównego punktu wejścia pakietu oraz przez cztery eksporty podścieżek do celowanych importów:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
Klasa `CircuitBreakerError` jest eksportowana **wyłącznie** z podścieżki `@kysera/infra/resilience`, a nie z głównego punktu wejścia pakietu.
:::

## Kluczowe funkcje {#key-features}

- **Monitorowanie stanu** — sprawdzanie łączności z bazą danych wraz ze śledzeniem opóźnień
- **Logika ponawiania** — automatyczne ponawianie prób z wykładniczym wycofywaniem (exponential backoff)
- **Ponawianie transakcji** — ponowne uruchamianie całych transakcji przy błędach serializacji i zakleszczeniach (deadlock)
- **Circuit Breaker** — zapobieganie awariom kaskadowym
- **Kontrolowane zamykanie (Graceful Shutdown)** — czyste zamykanie połączeń z bazą danych
- **Metryki puli** — monitorowanie puli połączeń (`pg`, `mysql2`, `better-sqlite3`, tarn; inne pule zwracają statyczne wartości zastępcze oznaczone flagą `detected: false`)

## Szybki start {#quick-start}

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

## Monitorowanie stanu {#health-monitoring}

### Podstawowe sprawdzanie stanu {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Poziomy statusu stanu:**

- `healthy` — opóźnienie < 100ms
- `degraded` — opóźnienie 100-500ms
- `unhealthy` — opóźnienie > 500ms lub nieudane połączenie

### Z metrykami puli {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Rozszerzone sprawdzanie stanu {#extended-health-check}

`performHealthCheck` opakowuje `checkDatabaseHealth`, dodając obiekt opcji oraz tryb szczegółowy:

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

### Ciągłe monitorowanie {#continuous-monitoring}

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

`HealthMonitor` implementuje `Disposable`, dzięki czemu współpracuje z jawnym zarządzaniem zasobami (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Metryki bazy danych {#database-metrics}

`getMetrics` agreguje rzeczywiste statystyki zapytań z bazy danych opakowanej za pomocą `withDebug()` z `@kysera/debug`:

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
`getMetrics` działa **wyłącznie** na bazie danych opakowanej przez `withDebug` — w przeciwnym razie rzuca błąd. Użyj strażnika typu `hasDatabaseMetrics(db)`, aby sprawdzić, czy instancja bazy danych śledzi metryki.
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

## Wzorce odporności {#resilience-patterns}

### Ponawianie z wykładniczym wycofywaniem {#retry-with-exponential-backoff}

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

**Rozpoznawane błędy przejściowe:**

- Sieć: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (zakleszczenie)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Wielokrotnego użytku wrapper ponawiania {#reusable-retry-wrapper}

`createRetryWrapper` opakowuje funkcję raz, dzięki czemu każde jej wywołanie jest ponawiane z tymi samymi opcjami:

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

### Ponawianie transakcji (błędy serializacji i zakleszczenia) {#transaction-retry-serialization-failures--deadlocks}

Przy poziomie izolacji `SERIALIZABLE`/`REPEATABLE READ` — lub zawsze wtedy, gdy dwie
transakcje ulegną zakleszczeniu — baza danych przerywa jedną z nich i oczekuje, że
**aplikacja** uruchomi ją ponownie. `withTransactionRetry` ponownie uruchamia cały
callback w **nowej transakcji** dla każdej próby, dzięki czemu przerwane próby nie pozostawiają
częściowych zapisów, a ponowienia widzą aktualne dane:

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

**Ponawiane kody błędów** (poprzez domyślne `shouldRetry: isSerializationError`):

| Dialekt | Kody |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | numer błędu 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (w tym warianty `SQLITE_BUSY_*`) |

Łańcuch `cause` opakowanych błędów jest przeszukiwany (do 5 poziomów).
`isSerializationError` jest celowo **węższe** niż `isTransientError`:
zerwania połączenia są wykluczone, ponieważ transakcja przerwana w trakcie zatwierdzania
mogła już zostać zatwierdzona — jej ponowne uruchomienie nie jest automatycznie bezpieczne.

Kysely 0.29.10 może oznaczyć błąd sterownika jako już zatwierdzony. Zarówno
`withRetry`, jak i `withTransactionRetry` propagują taki błąd bez kolejnej
próby, nawet gdy wrapper zawiera kod kwalifikujący się do ponowienia lub niestandardowe
`shouldRetry` zwraca `true`. Zachowaj oryginalny wyjątek w `cause` podczas
opakowywania błędów. Zabezpieczenie sprawdza zarówno `cause`, jak i `AggregateError.errors`.
Nieczytelny lub cykliczny graf błędów albo graf przekraczający 32 wpisy również
blokuje ponowienia. Jeśli wynik zatwierdzenia jest nieznany, uzgodnij stan
przed wysłaniem kolejnego zapisu.

Wartości domyślne różnią się od `withRetry` tam, gdzie ma to znaczenie przy konfliktach:
`delayMs: 100`, `maxDelayMs: 2000` (nadal wykładnicze wycofywanie + jitter),
`maxAttempts: 3`.

Dwie zasady dla callbacku:

1. **Musi być bezpieczny do ponownego uruchomienia.** Zewnętrzne efekty uboczne (publikacje
   do kolejek, wywołania HTTP) utrzymuj poza callbackiem lub uczyń je idempotentnymi.
2. **Ustaw izolację wewnątrz callbacku, jeśli jej potrzebujesz** — wywołaj
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (lub `REPEATABLE READ`) jako
   pierwszą instrukcję; każde ponowienie stosuje ją ponownie, ponieważ każda próba to
   zupełnie nowa transakcja.

Działa zarówno z `Kysely<DB>`, jak i `KyseraExecutor<DB>` — wywołuje wyłącznie
`db.transaction().execute(fn)`, więc executor opakowany wtyczkami zachowuje ich
aktywność podczas każdej próby.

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

**Stany wyłącznika:**

- `closed` — normalne działanie
- `open` — zbyt wiele błędów, żądania kończą się niepowodzeniem natychmiast
- `half-open` — testowanie odzyskania sprawności, przepuszcza jedno żądanie

**Kontrakt współbieżności:**
- `execute()`, `reset()` i `forceOpen()` serializują przejścia stanów za pomocą wewnętrznego muteksu — dlatego są asynchroniczne
- `getState()`, `isOpen()` i `isClosed()` są synchronicznymi odczytami migawki (JavaScript jest jednowątkowy, więc odczyty są atomowe i nie wymagają muteksu)
- Bezpieczny do użycia w wielu współbieżnych żądaniach

**CircuitBreakerError:**

`execute()` odrzuca z `CircuitBreakerError`, gdy wyłącznik jest otwarty (`'Circuit breaker is open'`) lub gdy w stanie `half-open` trwa już żądanie testowe (`'Circuit breaker is testing recovery'`). Klasa rozszerza `DatabaseError` z `@kysera/core` i jest eksportowana wyłącznie z podścieżki `@kysera/infra/resilience`.

### Połączona odporność {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Metryki puli połączeń {#connection-pool-metrics}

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

Typ puli jest wykrywany raz przy tworzeniu. Rozpoznawane pule: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` oraz **tarn.js** (pula używana przez `MssqlDialect` z Kysely oraz knex — wykrywana poprzez jej publiczne liczniki `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn ma `destroy()` zamiast `end()`, więc podczas przekazywania zrzutuj ją na `DatabasePool`).

Każdy wynik zawiera flagę `detected`, dzięki czemu dashboardy mogą odróżnić rzeczywiste dane od wartości zastępczych:

- Rozpoznane pule → rzeczywiste liczniki z `detected: true`
- Każdy inny typ puli → statyczne wartości zastępcze `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — traktuj je jako „nieznane”, a nie jako rzeczywiste wykorzystanie

Uwaga dla MSSQL: `MssqlDialect` z Kysely tworzy swoją pulę tarn wewnętrznie i jej nie udostępnia, więc w typowej konfiguracji Kysely dla MSSQL nie ma obiektu puli do przekazania do `createMetricsPool` — metryki tarn uzyskasz tylko wtedy, gdy samodzielnie utworzysz pulę tarn lub w inny sposób posiadasz do niej referencję.

## Kontrolowane zamykanie {#graceful-shutdown}

### Automatyczne procedury obsługi sygnałów {#automatic-signal-handlers}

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

### Ręczne zamykanie {#manual-shutdown}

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

### Kontroler zamykania {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Semantyka opróżniania {#drain-semantics}

Co faktycznie robi `gracefulShutdown`: uruchamia Twój hook `onShutdown`, a następnie wywołuje
`db.destroy()`, ścigając całość z `timeout`. Zachowanie podczas opróżniania
wynika więc z metody `destroy` **sterownika**, a nie z Kysera:

- **Zapytania w toku: opróżniane, nie przerywane.** W przypadku sterownika `pg`,
  `destroy()` to `pool.end()`, które czeka na zwrócenie pobranych połączeń —
  już uruchomione zapytanie kończy się normalnie, a zamykanie kończy się po
  jego zakończeniu (potwierdzone testem integracyjnym na działającym PostgreSQL).
  `pool.end()` w `mysql2` zachowuje się w ten sam sposób.
- **Nowe operacje: NIE są blokowane.** Nic nie powstrzymuje innego kodu przed wysyłaniem
  zapytań podczas trwania zamykania; zapytania, które nie zmieszczą się w oknie czasowym, kończą się błędem
  `"driver has already been destroyed"`. `isShuttingDown()` na kontrolerze
  to flaga, którą możesz sprawdzać, a nie bramka blokująca.
- **Po przekroczeniu limitu czasu: odrzucone, nie anulowane.** Jeśli opróżnianie trwa dłużej niż
  `timeout`, `gracefulShutdown` odrzuca obietnicę — ale `db.destroy()` nadal działa
  w tle (wyścig obietnic nie może go anulować).

Wzorzec czystego opróżniania to: **zatrzymaj przyjmowanie nowych zadań → poczekaj na operacje w toku →
zamknij pulę**:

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

## Dokumentacja API {#api-reference}

### Typy stanu {#health-types}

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

Zobacz [Metryki bazy danych](#database-metrics), aby poznać `GetMetricsOptions`, `MetricsResult` oraz strażnik typu `hasDatabaseMetrics`.

### Typy odporności {#resilience-types}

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

### Klasa CircuitBreaker {#circuitbreaker-class}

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

### Typy puli {#pool-types}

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

### Typy zamykania {#shutdown-types}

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

## Dobre praktyki {#best-practices}

1. **Zawsze używaj monitorowania stanu w środowisku produkcyjnym**
2. **Łącz mechanizm ponawiania i circuit breaker** dla maksymalnej odporności
3. **Ustawiaj odpowiednie limity czasu** dopasowane do Twojego SLA
4. **Monitoruj metryki puli**, aby zapobiegać wyczerpaniu połączeń
5. **Rejestruj procedury zamykania wcześnie**, aby zapobiegać wyciekom zasobów
