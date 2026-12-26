---
title: "@kysera/infra"
description: "基础设施工具 API 参考"
slug: "/zh/docs/api/infra"
locale: "zh"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

适用于 Kysera 的基础设施工具——健康监控、弹性模式和优雅关闭。

## 安装 {#installation}

```bash
npm install @kysera/infra kysely
```

## 概述 {#overview}

**依赖：** @kysera/core（peer: kysely >=0.29.0）

:::info{title="包类型"}
这是一个提供基础设施和弹性特性的**工具包**。它不属于 Repository/DAL 模式，而是直接配合 Kysely 实例使用。
:::

## 模块导出 {#module-exports}

所有功能均可从包根目录导入，此外还提供四个子路径导出用于按需导入：

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` **仅**从 `@kysera/infra/resilience` 子路径导出，不从包根目录导出。
:::

## 核心特性 {#key-features}

- **健康监控** - 带延迟追踪的数据库连接检查
- **重试逻辑** - 带指数退避的自动重试
- **事务重试** - 在序列化失败和死锁时重新运行整个事务
- **熔断器** - 防止级联故障
- **优雅关闭** - 干净地终止数据库连接
- **连接池指标** - 连接池监控（`pg`、`mysql2`、`better-sqlite3`、tarn；其他连接池会报告标记为 `detected: false` 的静态占位值）

## 快速开始 {#quick-start}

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

## 健康监控 {#health-monitoring}

### 基础健康检查 {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**健康状态级别：**

- `healthy` - 延迟 < 100ms
- `degraded` - 延迟 100-500ms
- `unhealthy` - 延迟 > 500ms 或连接失败

### 带连接池指标 {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### 扩展健康检查 {#extended-health-check}

`performHealthCheck` 使用选项对象和详细模式封装了 `checkDatabaseHealth`：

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

### 持续监控 {#continuous-monitoring}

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

`HealthMonitor` 实现了 `Disposable`，因此支持显式资源管理（`using`）：

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### 数据库指标 {#database-metrics}

`getMetrics` 从使用 `@kysera/debug` 中的 `withDebug()` 包装的数据库聚合真实的查询统计信息：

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
`getMetrics` **仅**适用于经过 `withDebug` 包装的数据库——否则会抛出错误。使用 `hasDatabaseMetrics(db)` 类型守卫检查数据库实例是否追踪指标。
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

## 弹性模式 {#resilience-patterns}

### 带指数退避的重试 {#retry-with-exponential-backoff}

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

**识别的瞬态错误：**

- 网络：`ECONNREFUSED`、`ETIMEDOUT`、`ECONNRESET`、`EPIPE`
- PostgreSQL：`57P03`、`08006`、`40001`、`40P01`（死锁）
- MySQL：`ER_LOCK_DEADLOCK`、`ER_LOCK_WAIT_TIMEOUT`
- SQLite：`SQLITE_BUSY`、`SQLITE_LOCKED`

### 可复用的重试包装器 {#reusable-retry-wrapper}

`createRetryWrapper` 只需包装函数一次，之后的每次调用都会使用相同选项进行重试：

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

### 事务重试（序列化失败与死锁） {#transaction-retry-serialization-failures--deadlocks}

在 `SERIALIZABLE`/`REPEATABLE READ` 隔离级别下——或者每当两个事务发生死锁时——数据库会中止其中一个事务，并期望由**应用程序**重新运行它。`withTransactionRetry` 会在每次尝试时在一个**全新的事务**中重新运行整个回调，因此被中止的尝试不会留下部分写入，且重试能看到最新数据：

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

**触发重试的错误码**（通过默认的 `shouldRetry: isSerializationError`）：

| 方言 | 错误码 |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | 错误号 1205（死锁牺牲者） |
| SQLite | `SQLITE_BUSY`（包括 `SQLITE_BUSY_*` 变体） |

对于包装过的错误，会沿着 `cause` 链向下检查（最多 5 层）。
`isSerializationError` 刻意比 `isTransientError` **更严格**：连接断开被排除在外，因为在提交中途被中断的事务可能已经提交成功——自动重新运行它并不安全。

Kysely 0.29.10 可以将驱动错误标记为已提交。`withRetry` 和 `withTransactionRetry` 都会直接传播该错误而不再进行尝试，即使外层包装错误带有可重试的错误码或自定义的 `shouldRetry` 返回 true 也是如此。包装错误时请在 `cause` 中保留原始异常。该保护机制会同时检查 `cause` 和 `AggregateError.errors`。不可读、存在环或超过 32 个条目的错误图同样会阻止重试。如果提交结果未知，请在提交另一次写入之前先核对结果。

在针对冲突的关键配置上，默认值与 `withRetry` 有所不同：
`delayMs: 100`、`maxDelayMs: 2000`（仍采用指数退避 + 抖动）、`maxAttempts: 3`。

回调函数的两条规则：

1. **必须可以安全重跑。** 将外部副作用（队列发布、HTTP 调用）放在回调之外，或使其具备幂等性。
2. **如有需要，在回调内部设置隔离级别**——将 `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`（或 `REPEATABLE READ`）作为第一条语句执行；因为每次尝试都是一个全新的事务，每次重试都会重新应用该设置。

同时适用于 `Kysely<DB>` 和 `KyseraExecutor<DB>`——它只调用 `db.transaction().execute(fn)`，因此经过插件包装的执行器在每次尝试中都会保持其插件处于激活状态。

### 熔断器 {#circuit-breaker}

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

**熔断状态：**

- `closed` - 正常运行
- `open` - 失败过多，请求立即失败
- `half-open` - 正在测试恢复，允许通过一个请求

**并发契约：**
- `execute()`、`reset()` 和 `forceOpen()` 通过内部互斥锁串行化状态转换——这就是它们是异步的原因
- `getState()`、`isOpen()` 和 `isClosed()` 是同步快照读取（JavaScript 是单线程的，因此读取是原子的，不需要互斥锁）
- 可安全地跨多个并发请求使用

**CircuitBreakerError：**

当熔断器处于开启状态（`'Circuit breaker is open'`）或半开状态的测试请求正在执行中（`'Circuit breaker is testing recovery'`）时，`execute()` 会以 `CircuitBreakerError` 拒绝。它继承自 `@kysera/core` 的 `DatabaseError`，并且仅从 `@kysera/infra/resilience` 子路径导出。

### 组合弹性模式 {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## 连接池指标 {#connection-pool-metrics}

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

连接池类型在创建时检测一次。可识别的连接池包括：`pg`（PostgreSQL）、`mysql2`、`better-sqlite3` 以及 **tarn.js**（Kysely 的 `MssqlDialect` 和 knex 使用的连接池——通过其公开的 `numUsed()`/`numFree()`/`numPendingAcquires()` 计数器检测；tarn 使用 `destroy()` 而非 `end()`，因此在传入时请将其强转为 `DatabasePool`）。

每个结果都带有 `detected` 标志，以便仪表盘区分真实数据和占位值：

- 可识别的连接池 → 带有 `detected: true` 的真实计数器
- 任何其他连接池类型 → 静态占位值 `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` —— 请将其视为“未知”，而不是真实的使用率

关于 MSSQL 的说明：Kysely 的 `MssqlDialect` 会在内部构造其 tarn 连接池且不对外暴露，因此在典型的 Kysely MSSQL 配置中，没有连接池对象可以传递给 `createMetricsPool`——只有当你自己构造或以其他方式持有 tarn 连接池时，才能获取 tarn 指标。

## 优雅关闭 {#graceful-shutdown}

### 自动信号处理器 {#automatic-signal-handlers}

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

### 手动关闭 {#manual-shutdown}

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

### 关闭控制器 {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### 排空语义 {#drain-semantics}

`gracefulShutdown` 的实际行为是：运行你的 `onShutdown` 钩子，然后调用 `db.destroy()`，并将整个过程与 `timeout` 竞速。因此，排空（draining）行为取决于**驱动**的 destroy 实现，而不是 Kysera：

- **进行中的查询：排空等待，而非强制终止。** 对于 `pg` 驱动，`destroy()` 即 `pool.end()`，它会等待已借出的连接归还——已在运行的查询会正常完成，关闭操作会在其结束后 resolve（已通过针对真实 PostgreSQL 的集成测试验证）。`mysql2` 的 `pool.end()` 行为相同。
- **新请求：不会拦截。** 在关闭过程中没有任何机制阻止其他代码发起查询；错过窗口期的查询会因“driver has already been destroyed”而失败。控制器上的 `isShuttingDown()` 是一个供你检查的标志，而不是拦截门。
- **超时时：拒绝 Promise，而非取消操作。** 如果排空耗时超过 `timeout`，`gracefulShutdown` 会 reject——但 `db.destroy()` 仍会在后台继续运行（Promise 竞速无法取消它）。

实现干净排空的模式是：**停止接收新请求 → 等待进行中的工作完成 → 关闭连接池**：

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

## API 参考 {#api-reference}

### 健康检查类型 {#health-types}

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

有关 `GetMetricsOptions`、`MetricsResult` 和 `hasDatabaseMetrics` 类型守卫，请参阅[数据库指标](#database-metrics)。

### 弹性类型 {#resilience-types}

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

### CircuitBreaker 类 {#circuitbreaker-class}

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

### 连接池类型 {#pool-types}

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

### 关闭类型 {#shutdown-types}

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

## 最佳实践 {#best-practices}

1. **在生产环境中始终使用健康监控**
2. **结合重试与熔断器**以获得最大弹性
3. **设置符合你 SLA 的合适超时时间**
4. **监控连接池指标**以防止连接耗尽
5. **尽早注册关闭处理器**以防止资源泄漏
