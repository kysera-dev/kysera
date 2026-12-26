---
title: "@kysera/infra"
description: "Справочник API инфраструктурных утилит"
slug: "/ru/docs/api/infra"
locale: "ru"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Инфраструктурные утилиты для Kysera — мониторинг состояния (health monitoring), паттерны отказоустойчивости и корректное завершение работы (graceful shutdown).

## Установка {#installation}

```bash
npm install @kysera/infra kysely
```

## Обзор {#overview}

**Зависимости:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Тип пакета"}
Это **утилитарный пакет**, предоставляющий инфраструктурные возможности и механизмы отказоустойчивости. Он не является частью паттерна Repository/DAL и работает напрямую с экземплярами Kysely.
:::

## Экспорты модуля {#module-exports}

Все возможности доступны из корня пакета, а также предусмотрены четыре подпути экспорта для точечного импорта:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` экспортируется **только** из подпути `@kysera/infra/resilience`, а не из корня пакета.
:::

## Ключевые возможности {#key-features}

- **Мониторинг состояния** — проверка подключения к базе данных с отслеживанием задержки
- **Логика повторных попыток (Retry)** — автоматические повторы с экспоненциальной задержкой
- **Повтор транзакций** — повторный запуск всей транзакции при ошибках сериализации и взаимоблокировках (deadlock)
- **Circuit Breaker** — предотвращение каскадных сбоев
- **Корректное завершение работы (Graceful Shutdown)** — чистое закрытие подключений к базе данных
- **Метрики пула** — мониторинг пула соединений (`pg`, `mysql2`, `better-sqlite3`, tarn; другие пулы возвращают статические заглушки с флагом `detected: false`)

## Быстрый старт {#quick-start}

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

## Мониторинг состояния {#health-monitoring}

### Базовая проверка состояния {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Уровни состояния здоровья:**

- `healthy` — задержка < 100 мс
- `degraded` — задержка 100–500 мс
- `unhealthy` — задержка > 500 мс или ошибка подключения

### С метриками пула {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Расширенная проверка состояния {#extended-health-check}

`performHealthCheck` оборачивает `checkDatabaseHealth`, добавляя объект настроек и подробный режим:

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

### Непрерывный мониторинг {#continuous-monitoring}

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

`HealthMonitor` реализует `Disposable`, поэтому он работает с явным управлением ресурсами (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Метрики базы данных {#database-metrics}

`getMetrics` агрегирует реальную статистику запросов из базы данных, обёрнутой с помощью `withDebug()` из `@kysera/debug`:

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
`getMetrics` работает **только** с базой данных, обёрнутой в `withDebug` — в противном случае выбрасывается ошибка. Используйте предикат типа `hasDatabaseMetrics(db)`, чтобы проверить, отслеживает ли экземпляр базы данных метрики.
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

## Паттерны отказоустойчивости {#resilience-patterns}

### Повторные попытки с экспоненциальной задержкой {#retry-with-exponential-backoff}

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

**Распознаваемые временные ошибки:**

- Сеть: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (взаимоблокировка)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Переиспользуемая обёртка для повторных попыток {#reusable-retry-wrapper}

`createRetryWrapper` оборачивает функцию один раз, чтобы каждый её вызов повторялся с теми же настройками:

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

### Повтор транзакций (ошибки сериализации и взаимоблокировки) {#transaction-retry-serialization-failures--deadlocks}

При уровне изоляции `SERIALIZABLE`/`REPEATABLE READ` — или когда две транзакции попадают во взаимоблокировку — база данных прерывает одну из них и ожидает, что **приложение** запустит её повторно. `withTransactionRetry` перезапускает весь колбэк в **новой транзакции** на каждую попытку, поэтому прерванные попытки не оставляют частичных записей, а повторы видят актуальные данные:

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

**Коды ошибок для повтора** (через `shouldRetry: isSerializationError` по умолчанию):

| Диалект | Коды |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | номер ошибки 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (включая варианты `SQLITE_BUSY_*`) |

Цепочка `cause` обёрнутых ошибок прослеживается на глубину до 5 уровней.
`isSerializationError` намеренно **уже**, чем `isTransientError`:
обрывы соединения исключены, так как транзакция, прерванная в середине фиксации (commit), могла уже зафиксироваться — её повторное выполнение не является автоматически безопасным.

Kysely 0.29.10 может помечать ошибку драйвера как уже зафиксированную (already committed). И `withRetry`, и `withTransactionRetry` пробрасывают такую ошибку без повторной попытки, даже если обёртка содержит повторяемый код или пользовательский `shouldRetry` возвращает `true`. При оборачивании ошибок сохраняйте исходное исключение в `cause`. Проверка просматривает как `cause`, так и `AggregateError.errors`. Нечитаемый или циклический граф ошибок, а также граф, превышающий 32 записи, также блокирует повторы. Если исход фиксации неизвестен, сверьте состояние данных перед отправкой повторной записи.

Значения по умолчанию отличаются от `withRetry` там, где это важно для конфликтов:
`delayMs: 100`, `maxDelayMs: 2000` (по-прежнему экспоненциальная задержка + jitter),
`maxAttempts: 3`.

Два правила для колбэка:

1. **Он должен быть безопасен для повторного выполнения.** Выносите внешние побочные эффекты (публикацию в очереди, HTTP-запросы) за пределы колбэка либо делайте их идемпотентными.
2. **Устанавливайте уровень изоляции внутри колбэка, если он вам нужен** — выполняйте `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (или `REPEATABLE READ`) первым оператором; каждый повтор применит его заново, так как каждая попытка — это совершенно новая транзакция.

Работает как с `Kysely<DB>`, так и с `KyseraExecutor<DB>` — вызывается только `db.transaction().execute(fn)`, поэтому обёрнутый плагинами исполнитель сохраняет активность своих плагинов в каждой попытке.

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

**Состояния автомата:**

- `closed` — нормальная работа
- `open` — слишком много сбоев, запросы отклоняются немедленно
- `half-open` — проверка восстановления, пропускается один запрос

**Контракт конкурентности:**
- `execute()`, `reset()` и `forceOpen()` сериализуют переходы состояний через внутренний мьютекс — поэтому они асинхронны
- `getState()`, `isOpen()` и `isClosed()` — синхронные снимки состояния (JavaScript однопоточен, поэтому чтения атомарны и не требуют мьютекса)
- Безопасно использовать при множестве одновременных запросов

**CircuitBreakerError:**

`execute()` отклоняет промис с `CircuitBreakerError`, когда цепь разомкнута (`'Circuit breaker is open'`) или когда в состоянии `half-open` уже выполняется тестовый запрос (`'Circuit breaker is testing recovery'`). Ошибка наследуется от `DatabaseError` из `@kysera/core` и экспортируется только из подпути `@kysera/infra/resilience`.

### Комбинированная отказоустойчивость {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Метрики пула соединений {#connection-pool-metrics}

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

Тип пула определяется один раз при создании. Распознаваемые пулы: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` и **tarn.js** (пул, который используют `MssqlDialect` в kysely и knex — определяется по публичным счётчикам `numUsed()`/`numFree()`/`numPendingAcquires()`; у tarn используется `destroy()` вместо `end()`, поэтому при передаче приведите его к `DatabasePool`).

Каждый результат содержит флаг `detected`, чтобы дашборды могли отличать реальные данные от заглушки:

- Распознаваемые пулы → реальные счётчики с `detected: true`
- Любой другой тип пула → статические заглушки `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — трактуйте их как «неизвестно», а не как реальную утилизацию

Примечание для MSSQL: `MssqlDialect` из kysely создаёт пул tarn внутри себя и не открывает к нему доступ, поэтому в типичной конфигурации kysely для MSSQL нет объекта пула, который можно передать в `createMetricsPool` — метрики tarn доступны только тогда, когда вы создаёте или иным способом удерживаете пул tarn самостоятельно.

## Корректное завершение работы {#graceful-shutdown}

### Автоматические обработчики сигналов {#automatic-signal-handlers}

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

### Ручное завершение работы {#manual-shutdown}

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

### Контроллер завершения работы {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Семантика дренирования (Drain) {#drain-semantics}

Что на самом деле делает `gracefulShutdown`: запускает ваш хук `onShutdown`, затем вызывает `db.destroy()`, устраивая гонку всего процесса с `timeout`. Таким образом, поведение дренирования определяется методом `destroy` **драйвера**, а не Kysera:

- **Выполняющиеся запросы: дожидаются завершения, а не прерываются.** В драйвере `pg` метод `destroy()` вызывает `pool.end()`, который ждёт возврата выданных соединений — уже выполняющийся запрос завершается штатно, и завершение работы резолвится после его окончания (закреплено интеграционным тестом на живом PostgreSQL). `pool.end()` в `mysql2` ведёт себя так же.
- **Новые запросы: НЕ блокируются автоматически.** Ничто не мешает другому коду отправлять запросы во время завершения работы; запросы, не успевшие в окно, падают с ошибкой `"driver has already been destroyed"`. Метод `isShuttingDown()` у контроллера — это флаг, который можно проверять, а не ограничитель.
- **При таймауте: отклоняется, а не отменяется.** Если дренирование занимает больше времени, чем `timeout`, `gracefulShutdown` отклоняет промис — но `db.destroy()` продолжает выполняться в фоне (гонка промисов не может его отменить).

Паттерн для чистого дренирования: **остановить приём новых запросов → дождаться текущих задач → закрыть пул**:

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

## Справочник API {#api-reference}

### Типы проверок состояния {#health-types}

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

См. раздел [Метрики базы данных](#database-metrics), где описаны `GetMetricsOptions`, `MetricsResult` и предикат типа `hasDatabaseMetrics`.

### Типы отказоустойчивости {#resilience-types}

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

### Класс CircuitBreaker {#circuitbreaker-class}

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

### Типы пула {#pool-types}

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

### Типы завершения работы {#shutdown-types}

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

## Лучшие практики {#best-practices}

1. **Всегда используйте мониторинг состояния в продакшене**
2. **Комбинируйте retry и circuit breaker** для максимальной отказоустойчивости
3. **Задавайте подходящие таймауты**, соответствующие вашему SLA
4. **Отслеживайте метрики пула**, чтобы вовремя замечать исчерпание соединений
5. **Регистрируйте обработчики завершения работы как можно раньше**, чтобы избежать утечек
