---
title: "@kysera/infra"
description: "Tài liệu tham khảo API các tiện ích hạ tầng"
slug: "/vi/docs/api/infra"
locale: "vi"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Các tiện ích hạ tầng cho Kysera - giám sát tình trạng hệ thống, các mẫu phục hồi (resilience patterns) và tắt hệ thống an toàn (graceful shutdown).

## Cài đặt {#installation}

```bash
npm install @kysera/infra kysely
```

## Tổng quan {#overview}

**Phụ thuộc:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Loại gói"}
Đây là một **gói tiện ích** cung cấp các tính năng hạ tầng và khả năng phục hồi. Nó không thuộc mẫu Repository/DAL - gói này làm việc trực tiếp với các instance Kysely.
:::

## Các mục xuất của module {#module-exports}

Mọi thành phần đều có sẵn từ root của gói, cùng bốn subpath export để import riêng lẻ theo nhu cầu:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` **chỉ** được export từ subpath `@kysera/infra/resilience`, không export từ root của gói.
:::

## Tính năng chính {#key-features}

- **Giám sát tình trạng (Health Monitoring)** - Kiểm tra kết nối cơ sở dữ liệu kèm theo dõi độ trễ
- **Logic thử lại (Retry Logic)** - Tự động thử lại với cơ chế exponential backoff
- **Thử lại giao dịch (Transaction Retry)** - Chạy lại toàn bộ giao dịch khi gặp lỗi tuần tự hóa (serialization failure) và deadlock
- **Circuit Breaker** - Ngăn chặn lỗi dây chuyền (cascading failures)
- **Tắt hệ thống an toàn (Graceful Shutdown)** - Đóng các kết nối cơ sở dữ liệu sạch sẽ
- **Chỉ số Pool (Pool Metrics)** - Giám sát connection pool (`pg`, `mysql2`, `better-sqlite3`, tarn; các pool khác trả về giá trị giữ chỗ tĩnh có gắn cờ `detected: false`)

## Bắt đầu nhanh {#quick-start}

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

## Giám sát tình trạng {#health-monitoring}

### Kiểm tra tình trạng cơ bản {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Các mức trạng thái tình trạng (Health Status):**

- `healthy` - Độ trễ < 100ms
- `degraded` - Độ trễ 100-500ms
- `unhealthy` - Độ trễ > 500ms hoặc kết nối thất bại

### Kèm chỉ số Pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Kiểm tra tình trạng mở rộng {#extended-health-check}

`performHealthCheck` bọc `checkDatabaseHealth` với một đối tượng tùy chọn và chế độ chi tiết (verbose):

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

### Giám sát liên tục {#continuous-monitoring}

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

`HealthMonitor` triển khai `Disposable`, vì vậy nó hoạt động tốt với cơ chế quản lý tài nguyên tường minh (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Chỉ số cơ sở dữ liệu {#database-metrics}

`getMetrics` tổng hợp số liệu thống kê truy vấn thực tế từ một cơ sở dữ liệu được bọc bởi `withDebug()` từ `@kysera/debug`:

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
`getMetrics` **chỉ** hoạt động trên cơ sở dữ liệu đã bọc `withDebug` - nếu không nó sẽ ném ra lỗi. Sử dụng type guard `hasDatabaseMetrics(db)` để kiểm tra xem instance cơ sở dữ liệu có theo dõi chỉ số hay không.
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

## Các mẫu phục hồi (Resilience Patterns) {#resilience-patterns}

### Thử lại với Exponential Backoff {#retry-with-exponential-backoff}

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

**Các lỗi tạm thời (Transient Errors) được nhận diện:**

- Mạng: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Wrapper thử lại có thể tái sử dụng {#reusable-retry-wrapper}

`createRetryWrapper` bọc một hàm một lần duy nhất để mọi lần gọi đều được thử lại với cùng bộ tùy chọn:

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

### Thử lại giao dịch (Lỗi tuần tự hóa & Deadlock) {#transaction-retry-serialization-failures--deadlocks}

Dưới mức cô lập `SERIALIZABLE`/`REPEATABLE READ` — hoặc bất cứ khi nào hai giao dịch xảy ra deadlock — cơ sở dữ liệu sẽ hủy bỏ (abort) một trong hai giao dịch và kỳ vọng **ứng dụng** chạy lại nó. `withTransactionRetry` chạy lại toàn bộ callback trong một **giao dịch hoàn toàn mới** cho mỗi lần thử, nhờ vậy các lần thử bị hủy không để lại dữ liệu ghi dở dang và các lần thử lại luôn nhìn thấy dữ liệu mới nhất:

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

**Các mã lỗi được thử lại** (thông qua `shouldRetry: isSerializationError` mặc định):

| Dialect | Mã lỗi |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | mã lỗi số 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (bao gồm các biến thể `SQLITE_BUSY_*`) |

Chuỗi `cause` của các lỗi được bọc sẽ được truy vết theo (tối đa 5 cấp).
`isSerializationError` được thiết kế chủ đích **hẹp hơn** `isTransientError`:
lỗi rớt kết nối bị loại trừ vì một giao dịch bị ngắt giữa chừng lúc commit
có thể đã thực sự commit rồi — việc tự động chạy lại nó không đảm bảo an toàn.

Kysely 0.29.10 có thể đánh dấu một lỗi driver là đã commit. Cả
`withRetry` và `withTransactionRetry` đều lan truyền lỗi đó ra ngoài mà không thử lại thêm lần nào,
kể cả khi một wrapper mang mã lỗi có thể thử lại hoặc một hàm
`shouldRetry` tùy chỉnh trả về `true`. Hãy giữ nguyên exception gốc trong `cause` khi
bọc lỗi. Cơ chế bảo vệ sẽ kiểm tra cả `cause` và `AggregateError.errors`.
Một đồ thị lỗi không thể đọc, có chu trình, hoặc vượt quá 32 phần tử cũng sẽ
chặn việc thử lại. Nếu không xác định được kết quả commit, hãy đối soát lại kết quả
trước khi gửi một thao tác ghi khác.

Các giá trị mặc định khác với `withRetry` ở những điểm quan trọng đối với xung đột:
`delayMs: 100`, `maxDelayMs: 2000` (vẫn là exponential backoff + jitter),
`maxAttempts: 3`.

Hai nguyên tắc dành cho callback:

1. **Phải an toàn khi chạy lại.** Đặt các tác dụng phụ bên ngoài (đẩy tin nhắn vào queue, gọi HTTP) ra ngoài callback, hoặc đảm bảo chúng có tính lũy đẳng (idempotent).
2. **Thiết lập mức cô lập bên trong callback nếu bạn cần** — thực thi
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (hoặc `REPEATABLE READ`) như
   câu lệnh đầu tiên; mỗi lần thử lại sẽ áp dụng lại thiết lập này vì mỗi lần thử là một
   giao dịch hoàn toàn mới.

Hoạt động tốt với cả `Kysely<DB>` và `KyseraExecutor<DB>` — hàm chỉ gọi
`db.transaction().execute(fn)`, do đó một executor đã gắn plugin vẫn giữ nguyên
các plugin hoạt động bên trong mỗi lần thử.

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

**Các trạng thái của Circuit:**

- `closed` - Hoạt động bình thường
- `open` - Quá nhiều lỗi, các yêu cầu thất bại ngay lập tức
- `half-open` - Đang kiểm tra khả năng phục hồi, cho phép một yêu cầu đi qua

**Cam kết đồng thời (Concurrency Contract):**
- `execute()`, `reset()`, và `forceOpen()` tuần tự hóa các bước chuyển trạng thái thông qua một mutex nội bộ - đó là lý do chúng là hàm async
- `getState()`, `isOpen()`, và `isClosed()` là các thao tác đọc snapshot đồng bộ (JavaScript chạy đơn luồng, nên thao tác đọc mang tính nguyên tử và không cần mutex)
- An toàn khi sử dụng qua nhiều yêu cầu đồng thời

**CircuitBreakerError:**

`execute()` reject với `CircuitBreakerError` khi circuit đang mở (`'Circuit breaker is open'`) hoặc khi một yêu cầu kiểm tra ở trạng thái half-open đang chạy (`'Circuit breaker is testing recovery'`). Lớp này kế thừa `DatabaseError` từ `@kysera/core` và chỉ được export từ subpath `@kysera/infra/resilience`.

### Kết hợp các cơ chế phục hồi {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Chỉ số Connection Pool {#connection-pool-metrics}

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

Loại pool được nhận diện một lần khi khởi tạo. Các pool được hỗ trợ: `pg` (PostgreSQL), `mysql2`, `better-sqlite3`, và **tarn.js** (pool mà `MssqlDialect` của kysely và knex sử dụng — được nhận diện thông qua các bộ đếm công khai `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn có `destroy()` thay vì `end()`, nên hãy ép kiểu nó sang `DatabasePool` khi truyền vào).

Mỗi kết quả đều mang cờ `detected` để bảng điều khiển (dashboard) phân biệt được số liệu thật với giá trị giả lập:

- Các pool được hỗ trợ → bộ đếm thực tế với `detected: true`
- Bất kỳ loại pool nào khác → giá trị giữ chỗ tĩnh `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — hãy coi các giá trị này là "không xác định", không phải mức sử dụng thực tế

Lưu ý cho MSSQL: `MssqlDialect` của kysely tự khởi tạo tarn pool ở bên trong và không lộ nó ra ngoài, vì vậy trong một thiết lập kysely MSSQL thông thường sẽ không có đối tượng pool để truyền vào `createMetricsPool` — bạn chỉ lấy được chỉ số tarn khi tự khởi tạo hoặc nắm giữ tarn pool theo cách khác.

## Tắt hệ thống an toàn (Graceful Shutdown) {#graceful-shutdown}

### Bộ xử lý tín hiệu tự động {#automatic-signal-handlers}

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

### Tắt thủ công {#manual-shutdown}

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

### Bộ điều khiển tắt hệ thống {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Ngữ nghĩa xả kết nối (Drain Semantics) {#drain-semantics}

Những gì `gracefulShutdown` thực sự làm: chạy hook `onShutdown` của bạn, sau đó gọi
`db.destroy()`, và cho toàn bộ quá trình chạy đua (race) với `timeout`. Hành vi xả kết nối
do đó bắt nguồn từ hàm `destroy` của **driver**, không phải từ Kysera:

- **Các truy vấn đang chạy: được xả hết, không bị ngắt ngang.** Với driver `pg`,
  `destroy()` chính là `pool.end()`, hàm này đợi các kết nối đang được mượn được
  trả lại — một truy vấn đang chạy sẽ hoàn tất bình thường và quá trình tắt chỉ hoàn thành
  sau khi nó kết thúc (đã được kiểm chứng bằng integration test trên PostgreSQL thực).
  `pool.end()` của `mysql2` cũng hoạt động tương tự.
- **Công việc mới: KHÔNG bị chặn tự động.** Không có gì ngăn mã nguồn khác gửi thêm truy vấn
  trong khi quá trình tắt đang diễn ra; các truy vấn lỡ nhịp sẽ thất bại với lỗi
  "driver has already been destroyed". `isShuttingDown()` trên bộ điều khiển
  là một cờ để bạn kiểm tra, không phải là cổng chặn tự động.
- **Khi hết thời gian chờ (timeout): bị reject, không bị hủy.** Nếu quá trình xả kéo dài hơn
  `timeout`, `gracefulShutdown` sẽ reject — nhưng `db.destroy()` vẫn tiếp tục chạy ở
  chế độ nền (một `Promise.race` không thể hủy bỏ nó).

Mô hình chuẩn để xả kết nối sạch sẽ là: **ngừng nhận yêu cầu mới → đợi các tác vụ đang chạy →
tắt pool**:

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

## Tài liệu tham khảo API {#api-reference}

### Kiểu dữ liệu Health {#health-types}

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

Xem [Chỉ số cơ sở dữ liệu](#database-metrics) để biết `GetMetricsOptions`, `MetricsResult`, và type guard `hasDatabaseMetrics`.

### Kiểu dữ liệu Resilience {#resilience-types}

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

### Lớp CircuitBreaker {#circuitbreaker-class}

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

### Kiểu dữ liệu Pool {#pool-types}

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

### Kiểu dữ liệu Shutdown {#shutdown-types}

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

## Thực hành tốt nhất {#best-practices}

1. **Luôn sử dụng giám sát tình trạng trong môi trường production**
2. **Kết hợp retry và circuit breaker** để đạt khả năng phục hồi tối đa
3. **Thiết lập timeout phù hợp** khớp với SLA của bạn
4. **Giám sát chỉ số pool** để phát hiện tình trạng cạn kiệt kết nối
5. **Đăng ký các bộ xử lý tắt hệ thống từ sớm** để tránh rò rỉ tài nguyên
