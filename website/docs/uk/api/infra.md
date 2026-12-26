---
title: "@kysera/infra"
description: "Довідник API інфраструктурних утиліт"
slug: "/uk/docs/api/infra"
locale: "uk"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Інфраструктурні утиліти для Kysera — моніторинг стану, патерни відмовостійкості та коректне завершення роботи (graceful shutdown).

## Встановлення {#installation}

```bash
npm install @kysera/infra kysely
```

## Огляд {#overview}

**Залежності:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Тип пакета"}
Це **допоміжний пакет**, який надає інфраструктурні можливості та засоби відмовостійкості. Він не є частиною патерну Repository/DAL — він працює безпосередньо з екземплярами Kysely.
:::

## Експорти модулів {#module-exports}

Усе доступно з кореня пакета, а також передбачено чотири підшляхи експорту для точкового імпорту:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` експортується **лише** з підшляху `@kysera/infra/resilience`, а не з кореня пакета.
:::

## Основні можливості {#key-features}

- **Моніторинг стану** — перевірка підключення до бази даних із відстеженням затримки
- **Логіка повторних спроб** — автоматичні повторні спроби з експоненційною затримкою
- **Повторні спроби транзакцій** — повторне виконання всієї транзакції у разі збоїв серіалізації та взаємних блокувань (deadlock)
- **Запобіжник (Circuit Breaker)** — запобігання каскадним збоям
- **Коректне завершення роботи** — безпечне закриття з'єднань із базою даних
- **Метрики пулу** — моніторинг пулу з'єднань (`pg`, `mysql2`, `better-sqlite3`, tarn; інші пули повертають статичні заповнювачі з позначкою `detected: false`)

## Швидкий старт {#quick-start}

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

## Моніторинг стану {#health-monitoring}

### Базова перевірка стану {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Рівні стану:**

- `healthy` — затримка < 100 мс
- `degraded` — затримка 100–500 мс
- `unhealthy` — затримка > 500 мс або збій підключення

### Із метриками пулу {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Розширена перевірка стану {#extended-health-check}

`performHealthCheck` обгортає `checkDatabaseHealth` об'єктом параметрів і докладним режимом:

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

### Безперервний моніторинг {#continuous-monitoring}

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

`HealthMonitor` реалізує `Disposable`, тому працює з явним керуванням ресурсами (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Метрики бази даних {#database-metrics}

`getMetrics` агрегує реальну статистику запитів із бази даних, обгорнутої за допомогою `withDebug()` із `@kysera/debug`:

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
`getMetrics` працює **лише** з базою даних, обгорнутою в `withDebug`, — інакше вона викидає помилку. Використовуйте type guard `hasDatabaseMetrics(db)`, щоб перевірити, чи відстежує екземпляр бази даних метрики.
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

## Патерни відмовостійкості {#resilience-patterns}

### Повторні спроби з експоненційною затримкою {#retry-with-exponential-backoff}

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

**Розпізнавані тимчасові помилки:**

- Мережа: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (взаємне блокування)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Багаторазова обгортка для повторних спроб {#reusable-retry-wrapper}

`createRetryWrapper` обгортає функцію один раз, щоб кожен виклик повторювався з тими самими параметрами:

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

### Повторні спроби транзакцій (збої серіалізації та взаємні блокування) {#transaction-retry-serialization-failures--deadlocks}

За рівня ізоляції `SERIALIZABLE`/`REPEATABLE READ` — або коли дві транзакції потрапляють у взаємне блокування — база даних перериває одну з них і очікує, що **застосунок** виконає її повторно. `withTransactionRetry` повторно виконує весь callback у **новій транзакції** для кожної спроби, тому перервані спроби не залишають часткових записів, а повторні спроби бачать актуальні дані:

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

**Коди помилок, для яких виконується повтор** (через усталений `shouldRetry: isSerializationError`):

| Діалект | Коди |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | номер помилки 1205 (жертва взаємного блокування) |
| SQLite | `SQLITE_BUSY` (включно з варіантами `SQLITE_BUSY_*`) |

Ланцюжок `cause` обгорнутих помилок простежується (до 5 рівнів).
`isSerializationError` навмисно **вужчий**, ніж `isTransientError`:
розриви з'єднання виключено, оскільки транзакція, перервана посеред фіксації (commit), уже могла бути зафіксована — її повторне виконання не є автоматично безпечним.

Kysely 0.29.10 може позначати помилку драйвера як уже зафіксовану. І `withRetry`, і `withTransactionRetry` прокидають таку помилку без додаткової спроби, зокрема навіть коли обгортка містить код, що підлягає повтору, або користувацька функція `shouldRetry` повертає `true`. Під час обгортання помилок зберігайте вихідний виняток у `cause`. Захист перевіряє як `cause`, так і `AggregateError.errors`. Нечитабельний або циклічний граф помилок, чи такий, що перевищує 32 записи, також блокує повторні спроби. Якщо результат фіксації невідомий, узгодьте стан даних перед надсиланням наступного запису.

Усталені параметри відрізняються від `withRetry` там, де це важливо для конфліктів:
`delayMs: 100`, `maxDelayMs: 2000` (так само експоненційна затримка + jitter),
`maxAttempts: 3`.

Два правила для callback:

1. **Він має бути безпечним для повторного виконання.** Тримайте зовнішні побічні ефекти (публікації в чергу, HTTP-виклики) поза межами callback або зробіть їх ідемпотентними.
2. **Встановлюйте рівень ізоляції всередині callback, якщо це потрібно** — виконуйте `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (або `REPEATABLE READ`) як першу інструкцію; кожна повторна спроба застосовує її знову, оскільки кожна спроба є абсолютно новою транзакцією.

Працює як із `Kysely<DB>`, так і з `KyseraExecutor<DB>` — викликає лише `db.transaction().execute(fn)`, тож обгорнутий плагінами виконавець зберігає активність своїх плагінів у кожній спробі.

### Запобіжник (Circuit Breaker) {#circuit-breaker}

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

**Стани запобіжника:**

- `closed` — нормальна робота
- `open` — занадто багато збоїв, запити завершуються помилкою негайно
- `half-open` — тестування відновлення, пропускає один запит

**Контракт конкурентності:**
- `execute()`, `reset()` і `forceOpen()` серіалізують переходи станів через внутрішній м'ютекс — саме тому вони асинхронні
- `getState()`, `isOpen()` і `isClosed()` — синхронні читання знімка стану (JavaScript однопотоковий, тому читання є атомарними і не потребують м'ютекса)
- Безпечно використовувати між кількома одночасними запитами

**CircuitBreakerError:**

`execute()` відхиляється з `CircuitBreakerError`, коли запобіжник відкритий (`'Circuit breaker is open'`) або коли тестовий запит у стані `half-open` уже виконується (`'Circuit breaker is testing recovery'`). Цей клас успадковує `DatabaseError` із `@kysera/core` та експортується лише з підшляху `@kysera/infra/resilience`.

### Комбінована відмовостійкість {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Метрики пулу з'єднань {#connection-pool-metrics}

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

Тип пулу визначається один раз під час створення. Розпізнавані пули: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` і **tarn.js** (пул, який використовують `MssqlDialect` у kysely та knex — визначається через його публічні лічильники `numUsed()`/`numFree()`/`numPendingAcquires()`; у tarn є `destroy()` замість `end()`, тож під час передавання приведіть його до `DatabasePool`).

Кожен результат містить прапорець `detected`, щоб дашборди могли відрізняти реальні дані від заглушки:

- Розпізнавані пули → реальні лічильники з `detected: true`
- Будь-який інший тип пулу → статичні заповнювачі `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — сприймайте їх як «невідомо», а не як реальне завантаження

Примітка для MSSQL: `MssqlDialect` у kysely створює свій пул tarn усередині й не відкриває до нього доступ, тож у типовому налаштуванні MSSQL із kysely немає об'єкта пулу, який можна передати в `createMetricsPool` — метрики tarn доступні лише тоді, коли ви створюєте або іншим чином утримуєте пул tarn самостійно.

## Коректне завершення роботи {#graceful-shutdown}

### Автоматичні обробники сигналів {#automatic-signal-handlers}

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

### Ручне завершення роботи {#manual-shutdown}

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

### Контролер завершення роботи {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Семантика вичерпання запитів (Drain) {#drain-semantics}

Що насправді робить `gracefulShutdown`: запускає ваш хук `onShutdown`, а потім викликає `db.destroy()`, змагаючись із `timeout`. Таким чином, поведінка вичерпання залежить від `destroy()` **драйвера**, а не від Kysera:

- **Поточні запити: завершуються плавно, а не обриваються.** У драйвері `pg` метод `destroy()` — це `pool.end()`, який чекає повернення виданих з'єднань: запит, що вже виконується, завершується нормально, а завершення роботи настає після його закінчення (підтверджено інтеграційним тестом на реальному PostgreSQL). Метод `pool.end()` у `mysql2` поводиться так само.
- **Нові запити: НЕ блокуються.** Ніщо не заважає іншому коду надсилати запити під час завершення роботи; запити, що не встигли у вікно, завершуються з помилкою `"driver has already been destroyed"`. `isShuttingDown()` у контролері — це прапорець, який ви можете перевіряти, а не шлюз блокування.
- **У разі таймауту: відхиляється, а не скасовується.** Якщо вичерпання триває довше за `timeout`, `gracefulShutdown` відхиляється з помилкою — але `db.destroy()` продовжує виконуватися у фоні (перегони промісів не можуть його скасувати).

Патерн для чистого завершення такий: **зупинити приймання нових запитів → дочекатися поточних операцій → закрити пул**:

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

## Довідник API {#api-reference}

### Типи перевірки стану {#health-types}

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

Дивіться [Метрики бази даних](#database-metrics) для `GetMetricsOptions`, `MetricsResult` та type guard `hasDatabaseMetrics`.

### Типи відмовостійкості {#resilience-types}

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

### Клас CircuitBreaker {#circuitbreaker-class}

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

### Типи пулу {#pool-types}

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

### Типи завершення роботи {#shutdown-types}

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

## Найкращі практики {#best-practices}

1. **Завжди використовуйте моніторинг стану в продакшені**
2. **Поєднуйте повторні спроби та запобіжник** для максимальної відмовостійкості
3. **Встановлюйте доцільні таймаути**, що відповідають вашому SLA
4. **Відстежуйте метрики пулу**, щоб запобігти вичерпанню з'єднань
5. **Реєструйте обробники завершення роботи якомога раніше**, щоб уникати витоків ресурсів
