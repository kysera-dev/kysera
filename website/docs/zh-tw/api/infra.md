---
title: "@kysera/infra"
description: "基礎設施工具 API 參考"
slug: "/zh-tw/docs/api/infra"
locale: "zh-tw"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Kysera 的基礎設施工具 — 健康監控、韌性模式與優雅關機。

## 安裝 {#installation}

```bash
npm install @kysera/infra kysely
```

## 概覽 {#overview}

**相依套件：** @kysera/core（peer: kysely >=0.29.0）

:::info{title="套件類型"}
這是一個提供基礎設施與韌性功能的**工具套件**。它不屬於 Repository/DAL 模式的一部分，而是直接與 Kysely 實例搭配運作。
:::

## 模組匯出 {#module-exports}

所有項目皆可從套件根目錄匯入，此外也提供四個子路徑匯出以便進行精準匯入：

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` **僅**從 `@kysera/infra/resilience` 子路徑匯出，不會從套件根目錄匯出。
:::

## 主要功能 {#key-features}

- **健康監控** - 具備延遲追蹤的資料庫連線狀態檢查
- **重試邏輯** - 採用指數退避（exponential backoff）的自動重試
- **交易重試** - 發生序列化失敗或死結時重新執行整個交易
- **斷路器** - 防止連鎖失敗（cascading failures）
- **優雅關機** - 乾淨地終止資料庫連線
- **連線池指標** - 連線池監控（支援 `pg`、`mysql2`、`better-sqlite3`、tarn；其他連線池會回傳標記為 `detected: false` 的靜態佔位值）

## 快速開始 {#quick-start}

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

## 健康監控 {#health-monitoring}

### 基本健康檢查 {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**健康狀態等級：**

- `healthy` - 延遲 < 100ms
- `degraded` - 延遲 100-500ms
- `unhealthy` - 延遲 > 500ms 或連線失敗

### 包含連線池指標 {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### 擴充健康檢查 {#extended-health-check}

`performHealthCheck` 包裝了 `checkDatabaseHealth`，並提供選項物件與詳細（verbose）模式：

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

### 持續監控 {#continuous-monitoring}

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

`HealthMonitor` 實作了 `Disposable`，因此可搭配顯式資源管理（`using`）使用：

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### 資料庫指標 {#database-metrics}

`getMetrics` 會從使用 `@kysera/debug` 的 `withDebug()` 包裝的資料庫彙總真實的查詢統計資訊：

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
`getMetrics` **僅**適用於經過 `withDebug` 包裝的資料庫 — 否則會拋出錯誤。請使用 `hasDatabaseMetrics(db)` 型別守衛來檢查資料庫實例是否追蹤指標。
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

## 韌性模式 {#resilience-patterns}

### 指數退避重試 {#retry-with-exponential-backoff}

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

**可識別的暫時性錯誤：**

- 網路：`ECONNREFUSED`、`ETIMEDOUT`、`ECONNRESET`、`EPIPE`
- PostgreSQL：`57P03`、`08006`、`40001`、`40P01`（死結）
- MySQL：`ER_LOCK_DEADLOCK`、`ER_LOCK_WAIT_TIMEOUT`
- SQLite：`SQLITE_BUSY`、`SQLITE_LOCKED`

### 可重複使用的重試包裝函式 {#reusable-retry-wrapper}

`createRetryWrapper` 只需包裝函式一次，之後每次呼叫都會使用相同選項進行重試：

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

### 交易重試（序列化失敗與死結） {#transaction-retry-serialization-failures--deadlocks}

在 `SERIALIZABLE`/`REPEATABLE READ` 隔離等級下 — 或每當兩個交易發生死結時 — 資料庫會中止其中一個交易，並預期由**應用程式**重新執行它。`withTransactionRetry` 會在每次嘗試時於**全新的交易**中重新執行整個回呼，因此中止的嘗試不會留下部分寫入，且重試會讀取到最新資料：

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

**會觸發重試的錯誤代碼**（透過預設的 `shouldRetry: isSerializationError`）：

| 資料庫方言 | 錯誤代碼 |
|---|---|
| PostgreSQL | `40001`（serialization_failure）、`40P01`（deadlock_detected） |
| MySQL | `ER_LOCK_DEADLOCK`/1213、`ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | 錯誤編號 1205（deadlock victim） |
| SQLite | `SQLITE_BUSY`（包含 `SQLITE_BUSY_*` 變體） |

系統會追蹤包裝錯誤的 `cause` 鏈（最多 5 層）。`isSerializationError` 刻意設計得比 `isTransientError` **更嚴格**：連線中斷會被排除，因為在提交中途被中斷的交易可能已經成功提交 — 自動重新執行並不一定安全。

Kysely 0.29.10 可以將驅動程式錯誤標記為已提交（already committed）。`withRetry` 與 `withTransactionRetry` 都會直接傳遞該錯誤而不再次嘗試，即使包裝錯誤帶有可重試代碼或自訂 `shouldRetry` 回傳 true 亦然。包裝錯誤時，請將原始例外保留在 `cause` 中。此防護機制會檢查 `cause` 與 `AggregateError.errors`。若錯誤圖（error graph）無法讀取、存在循環或超過 32 個項目，同樣會阻擋重試。若不確定提交結果，請在提交另一次寫入前先核對結果。

針對衝突處理的重要預設值與 `withRetry` 不同：`delayMs: 100`、`maxDelayMs: 2000`（同樣採用指數退避 + 抖動）、`maxAttempts: 3`。

回呼函式需遵守兩項規則：

1. **必須可安全重複執行。** 請將外部副作用（佇列發布、HTTP 呼叫）移至回呼之外，或確保其具備冪等性（idempotent）。
2. **若有需要，請在回呼內部設定隔離等級** — 將 `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`（或 `REPEATABLE READ`）作為第一條陳述式；由於每次重試都是全新的交易，每次嘗試都會重新套用該設定。

同時支援 `Kysely<DB>` 與 `KyseraExecutor<DB>` — 它只會呼叫 `db.transaction().execute(fn)`，因此經外掛包裝的執行器在每次嘗試期間仍會保持其外掛啟用狀態。

### 斷路器 {#circuit-breaker}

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

**斷路器狀態：**

- `closed` - 正常運作
- `open` - 失敗次數過多，請求會立即失敗
- `half-open` - 測試復原狀態，允許單一請求通過

**並行合約：**
- `execute()`、`reset()` 與 `forceOpen()` 會透過內部互斥鎖（mutex）序列化狀態轉換 — 這也是它們為非同步的原因
- `getState()`、`isOpen()` 與 `isClosed()` 為同步快照讀取（JavaScript 為單執行緒，因此讀取為原子操作，不需互斥鎖）
- 可安全地跨多個並行請求使用

**CircuitBreakerError：**

當斷路器處於開啟狀態（`'Circuit breaker is open'`）或已有半開狀態測試請求正在執行中（`'Circuit breaker is testing recovery'`）時，`execute()` 會以 `CircuitBreakerError` 拒絕請求。它繼承自 `@kysera/core` 的 `DatabaseError`，且僅從 `@kysera/infra/resilience` 子路徑匯出。

### 組合韌性機制 {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## 連線池指標 {#connection-pool-metrics}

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

連線池類型會在建立時偵測一次。支援識別的連線池包含：`pg`（PostgreSQL）、`mysql2`、`better-sqlite3` 以及 **tarn.js**（Kysely 的 `MssqlDialect` 與 knex 所使用的連線池 — 透過其公開的 `numUsed()`/`numFree()`/`numPendingAcquires()` 計數器偵測；tarn 提供 `destroy()` 而非 `end()`，因此傳入時請將其轉型為 `DatabasePool`）。

每個結果都會帶有 `detected` 旗標，讓儀表板能區分真實數據與佔位值：

- 可識別的連線池 → 具備 `detected: true` 的真實計數器
- 任何其他連線池類型 → 靜態佔位值 `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — 請將這些數值視為「未知」，而非實際使用率

MSSQL 注意事項：Kysely 的 `MssqlDialect` 會在內部建構 tarn 連線池且不會將其對外公開，因此在一般的 Kysely MSSQL 設定中沒有可傳給 `createMetricsPool` 的連線池物件 — 唯有當您自行建構或以其他方式持有 tarn 連線池時，才能取得 tarn 指標。

## 優雅關機 {#graceful-shutdown}

### 自動訊號處理常式 {#automatic-signal-handlers}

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

### 手動關機 {#manual-shutdown}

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

### 關機控制器 {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### 排空語意 {#drain-semantics}

`gracefulShutdown` 實際上的運作方式為：執行您的 `onShutdown` 勾點（hook），接著呼叫 `db.destroy()`，並將整個流程與 `timeout` 競爭。因此排空（draining）行為取決於**驅動程式**的 destroy 實作，而非 Kysera：

- **執行中的查詢：排空等待，而非強制終止。** 在 `pg` 驅動程式中，`destroy()` 即為 `pool.end()`，會等待已借出的連線歸還 — 正在執行的查詢會正常完成，關機程序則在其結束後解析（已透過針對真實 PostgreSQL 的整合測試驗證）。`mysql2` 的 `pool.end()` 行為亦同。
- **新請求：不會被閘控阻擋。** 關機進行期間，沒有機制會阻止其他程式碼發出查詢；錯過時機的查詢會以「driver has already been destroyed」失敗。控制器上的 `isShuttingDown()` 僅是可供您檢查的旗標，而非閘門。
- **逾時情況：拒絕 Promise，而非取消操作。** 若排空耗時超過 `timeout`，`gracefulShutdown` 會拒絕（reject） — 但 `db.destroy()` 仍會在背景繼續執行（Promise 競爭無法取消它）。

乾淨排空的標準模式為：**停止接收新請求 → 等待執行中的工作完成 → 關閉連線池**：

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

## API 參考 {#api-reference}

### 健康檢查型別 {#health-types}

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

關於 `GetMetricsOptions`、`MetricsResult` 與 `hasDatabaseMetrics` 型別守衛，請參閱[資料庫指標](#database-metrics)。

### 韌性型別 {#resilience-types}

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

### CircuitBreaker 類別 {#circuitbreaker-class}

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

### 連線池型別 {#pool-types}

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

### 關機型別 {#shutdown-types}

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

## 最佳實踐 {#best-practices}

1. **在正式環境中務必使用健康監控**
2. **結合重試與斷路器**以獲得最高的系統韌性
3. **設定符合 SLA 的適當逾時時間**
4. **監控連線池指標**以預防連線耗盡
5. **及早註冊關機處理常式**以防止資源洩漏
