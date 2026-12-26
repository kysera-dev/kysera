---
title: "Vận hành Production"
description: "Kiểm tra sức khỏe, chỉ số pool, thử lại, circuit breaker và tắt hệ thống an toàn với @kysera/infra"
slug: "/vi/docs/guides/production"
locale: "vi"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Vận hành Production {#production-operations}

`@kysera/infra` đóng gói các thành phần nền tảng phục vụ vận hành mà một dịch vụ có sử dụng cơ sở dữ liệu cần trong môi trường production: kiểm tra sức khỏe (health check), chỉ số connection pool, thử lại với backoff, bộ ngắt mạch (circuit breaker) và tắt hệ thống an toàn (graceful shutdown). Thư viện không có dependency runtime của bên thứ ba và hoạt động với mọi dialect của Kysely.

```bash
pnpm add @kysera/infra
```

Mọi thành phần đều có thể import từ root của package, và mỗi module cũng được export dưới dạng subpath để import chi tiết hơn:

| Subpath                    | Thành phần                                                     |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` **chỉ** được export từ subpath `@kysera/infra/resilience`, không export từ root của package. Hãy import từ subpath đó khi bạn cần kiểm tra `instanceof`.

:::

## Kiểm tra sức khỏe (Health Checks) {#health-checks}

`checkDatabaseHealth` chạy một truy vấn ping gọn nhẹ (`SELECT 1`, với timeout 5 giây) và phân loại kết quả theo độ trễ: dưới 100&nbsp;ms là `healthy`, dưới 500&nbsp;ms là `degraded`, chậm hơn — hoặc có bất kỳ lỗi nào — là `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Cấu trúc kết quả:

```typescript
interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy' // worst of all checks
  checks: {
    name: string
    status: 'healthy' | 'degraded' | 'unhealthy'
    message?: string
    details?: Record<string, unknown>
  }[]
  errors?: string[]
  metrics?: {
    databaseVersion?: string
    poolMetrics?: {
      totalConnections: number
      activeConnections: number
      idleConnections: number
      waitingRequests: number
    }
    queryMetrics?: {
      totalQueries?: number
      avgResponseTime?: number
      slowQueries?: number
      errors?: number
    }
    checkLatency?: number
  }
  timestamp: Date
}
```

`performHealthCheck` là biến thể mở rộng nhận vào một object tùy chọn (`HealthCheckOptions`): `pool` cho các chỉ số kết nối, `verbose` để bao gồm thêm thông tin chẩn đoán (trường `databaseVersion` hiện tại chỉ là giá trị giữ chỗ), và một `logger` tùy chỉnh.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Chỉ số Pool {#pool-metrics}

`createMetricsPool` bọc một connection pool của driver (mà không làm biến đổi nó) và thêm phương thức `getMetrics()` trả về `{ total, active, idle, waiting }`. Truyền pool đã bọc vào các hàm kiểm tra sức khỏe để nhận được `poolMetrics` trong kết quả.

```typescript
import { Pool } from 'pg'
import { createMetricsPool } from '@kysera/infra/pool'
import { checkDatabaseHealth } from '@kysera/infra/health'

const pool = new Pool({ connectionString: 'postgresql://localhost/app', max: 10 })
const metricsPool = createMetricsPool(pool)

const result = await checkDatabaseHealth(db, metricsPool)
console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

Việc phát hiện driver chỉ diễn ra một lần, tại thời điểm khởi tạo:

- **`pg`** (PostgreSQL) — chỉ số thực tế từ `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — chỉ số thực tế từ danh sách kết nối nội bộ; `waiting` luôn là `0` (mysql2 không cung cấp giá trị này)
- **`better-sqlite3`** — SQLite không có pooling; báo cáo tĩnh một kết nối duy nhất (`total: 1`)
- **tarn.js** (pool đứng sau `MssqlDialect` của kysely và knex) — chỉ số thực tế từ `numUsed()` / `numFree()` / `numPendingAcquires()`, nếu bạn tự giữ đối tượng pool (`MssqlDialect` của kysely tự tạo tarn pool bên trong và không công khai đối tượng này)
- **Các trường hợp khác** — giá trị giữ chỗ tĩnh (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Mọi kết quả đều chứa `detected: boolean` — `true` khi các con số đến từ pool được nhận diện, `false` đối với các giá trị giữ chỗ. Chỉ cảnh báo dựa trên tình trạng bão hòa thực tế, không bao giờ dựa vào các con số có `detected: false`.

## Giám sát liên tục {#continuous-monitoring}

`HealthMonitor` chạy `checkDatabaseHealth` theo chu kỳ định kỳ và báo cáo từng kết quả cho một callback. Các lần kiểm tra bị chồng chéo sẽ bị bỏ qua (nếu một lần kiểm tra chạy lâu hơn chu kỳ, lượt tiếp theo sẽ bị hủy bỏ thay vì xếp chồng lên nhau).

```typescript
import { HealthMonitor } from '@kysera/infra/health'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000, // default: 30000
  pool: metricsPool,  // optional
  logger: myLogger    // optional
})

monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.notify(`Database ${result.status}`, result.errors)
  }
})

monitor.isRunning()      // true
monitor.getLastCheck()   // last HealthCheckResult (or undefined)
await monitor.checkNow() // immediate out-of-band check

monitor.destroy() // stops the interval (alias for stop())
```

`HealthMonitor` triển khai `Disposable`, vì vậy với cơ chế quản lý tài nguyên tường minh (TypeScript 5.2+), nó sẽ tự động dừng khi thoát khỏi phạm vi (scope):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Thử lại với Backoff {#retry-with-backoff}

`withRetry` thực thi lại một hàm khi gặp các lỗi tạm thời (transient failure) kèm theo exponential backoff và jitter:

```typescript
import { withRetry } from '@kysera/infra/resilience'

const users = await withRetry(() => db.selectFrom('users').selectAll().execute())

const order = await withRetry(
  () => db.insertInto('orders').values(orderData).execute(),
  {
    maxAttempts: 5,
    delayMs: 500,
    maxDelayMs: 10_000,
    onRetry: (attempt, error) => console.warn(`Retry #${attempt}`, error)
  }
)
```

`RetryOptions` và các giá trị mặc định:

| Tùy chọn       | Mặc định           | Ý nghĩa                                                             |
| -------------- | ------------------ | ------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Tổng số lần thử (phải tối thiểu là 1)                               |
| `delayMs`      | `1000`             | Thời gian chờ ban đầu giữa các lần thử                              |
| `maxDelayMs`   | `30000`            | Giới hạn tối đa cho exponential backoff (phải ≥ `delayMs`)          |
| `backoff`      | `true`             | Exponential backoff (`delayMs * 2^attempt`)                         |
| `jitterFactor` | `0.25`             | Ngẫu nhiên hóa mỗi khoảng chờ ±25% để tránh hiệu ứng thundering herd |
| `shouldRetry`  | `isTransientError` | Hàm vị từ (predicate) quyết định xem một lỗi có thể thử lại hay không |
| `onRetry`      | —                  | Callback `(attempt, error)` chạy trước mỗi lần thử lại              |

Hàm vị từ mặc định, `isTransientError`, kiểm tra `code` của lỗi (và `number`, đối với MSSQL) theo các nhóm lỗi tạm thời đã biết:

- **Mạng**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: nhóm lỗi mất kết nối (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), lỗi tuần tự hóa (serialization failure) `40001`, deadlock `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: timeout (`-2`), deadlock (`1205`), lock timeout (`1222`), lỗi kết nối (`-1`, `233`, `10054`, `10053`)

Để tạo một hàm có khả năng thử lại tái sử dụng được thay vì bọc tại từng điểm gọi, hãy dùng `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Thử lại toàn bộ Transaction {#retrying-whole-transactions}

`withRetry` chạy lại một *hàm*; điều đó không đúng đối với các transaction bị thua trong cuộc tranh chấp tuần tự hóa (serialization race) — transaction thất bại sẽ bị rollback, và lần thử lại phải là một **transaction mới** đọc lại dữ liệu hiện tại. Hãy dùng `withTransactionRetry` cho trường hợp đó:

```typescript
import { withTransactionRetry } from '@kysera/infra/resilience'

await withTransactionRetry(
  db, // Kysely or KyseraExecutor — plugins stay active inside attempts
  async trx => {
    // Optional: escalate isolation — re-applied on every attempt because
    // each attempt is a brand-new transaction
    // await sql`SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`.execute(trx)

    const seat = await trx
      .selectFrom('seats')
      .where('id', '=', seatId)
      .where('status', '=', 'free')
      .selectAll()
      .executeTakeFirst()
    if (!seat) throw new SeatTakenError(seatId)
    await trx.updateTable('seats').where('id', '=', seatId)
      .set({ status: 'held', held_by: userId }).execute()
  },
  { maxAttempts: 5, onRetry: attempt => metrics.increment('txn_retry') }
)
```

Hàm này chỉ thử lại đối với các lỗi thực sự cần "chạy lại từ đầu" (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (nạn nhân deadlock), SQLite `SQLITE_BUSY*`. Các lỗi kết nối cố tình **không** được thử lại — một transaction bị đứt kết nối giữa chừng khi commit có thể đã được commit thành công, nên việc chạy lại mù quáng có thể làm áp dụng trùng lặp. Hãy giữ các tác vụ phụ bên ngoài (gửi email, đẩy message vào queue) ra khỏi callback: mỗi lần thử đều thực thi lại callback từ đầu.

## Bộ ngắt mạch (Circuit Breaker) {#circuit-breaker}

`CircuitBreaker` chủ động từ chối nhanh (fail fast) khi đạt đến ngưỡng lỗi, thay vì tiếp tục dồn tải vào một cơ sở dữ liệu vốn đã sập. Các trạng thái: `closed` (bình thường), `open` (từ chối ngay lập tức), `half-open` (sau `resetTimeMs`, một request thăm dò được phép đi qua; nếu thành công sẽ đóng mạch lại, nếu thất bại sẽ mở mạch trở lại). Một lần thành công khi ở trạng thái `closed` sẽ đặt lại bộ đếm lỗi liên tiếp.

```typescript
import { CircuitBreaker, CircuitBreakerError } from '@kysera/infra/resilience'

// Positional form: threshold, resetTimeMs
const breaker = new CircuitBreaker(5, 60_000)

// Or the options form
const breaker2 = new CircuitBreaker({
  threshold: 5,       // default: 5 failures
  resetTimeMs: 60_000, // default: 60000
  onStateChange: (next, prev) => console.log(`circuit: ${prev} -> ${next}`)
})

try {
  const orders = await breaker.execute(() =>
    db.selectFrom('orders').selectAll().execute()
  )
} catch (error) {
  if (error instanceof CircuitBreakerError) {
    // Circuit is open — serve a fallback, do not retry immediately
  } else {
    throw error
  }
}
```

Việc kiểm tra trạng thái diễn ra đồng bộ; việc thay đổi trạng thái diễn ra bất đồng bộ (được bảo vệ bằng mutex):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Retry và breaker kết hợp với nhau một cách tự nhiên — đặt retry *bên trong* breaker để các lần thử lại chỉ tính là một lệnh gọi được bảo vệ:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Tắt hệ thống an toàn (Graceful Shutdown) {#graceful-shutdown}

`gracefulShutdown` chạy một hook `onShutdown` tùy chọn, sau đó gọi `db.destroy()`, chạy đua với một timeout (mặc định 30 giây; hàm sẽ reject với lỗi timeout nếu vượt quá). `registerShutdownHandlers` gắn cơ chế này vào các tín hiệu (signal) của tiến trình:

```typescript
import { registerShutdownHandlers } from '@kysera/infra/shutdown'

registerShutdownHandlers(db, {
  signals: ['SIGTERM', 'SIGINT'], // default
  timeout: 10_000,                // default: 30000
  onShutdown: async () => {
    monitor.destroy()
    await flushPendingWork()
  }
})
```

Khi nhận tín hiệu, nó đóng cơ sở dữ liệu và thoát với mã 0 (hoặc 1 nếu thất bại). Các tín hiệu trùng lặp trong quá trình tắt sẽ bị bỏ qua. Trong các runtime không hỗ trợ tín hiệu tiến trình, nó ghi một cảnh báo và không đăng ký gì cả — hãy dùng `createShutdownController` để điều khiển thủ công tại đó:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` là một wrapper đơn giản cho `db.destroy()` để đảm bảo tính đối xứng.

### Những gì thực sự được xả (và những gì không) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` chỉ bổ sung thêm timeout và một hook bao quanh `db.destroy()` — bản thân việc xả (draining) là hành vi của driver:

- **Các truy vấn đang chạy sẽ hoàn tất.** `destroy()` của driver `pg` là `pool.end()`, hàm này chờ các kết nối đang được mượn hoàn tất thay vì ngắt ngang (đã được xác minh bằng integration test trên PostgreSQL thực tế); `mysql2` cũng hoạt động tương tự.
- **Các truy vấn mới không bị chặn lại.** Bất kỳ truy vấn nào được gửi sau khi quá trình destroy bắt đầu sẽ thất bại với lỗi "driver has already been destroyed". Shutdown không phải là cổng chặn request.
- **`timeout` chỉ reject, không hủy tác vụ.** Sau khi reject do timeout, quá trình `destroy()` bên dưới vẫn tiếp tục chạy ở chế độ nền.

Vì vậy thứ tự xả nằm ở phía bạn: **ngừng nhận việc mới trước** (đóng HTTP server, ngừng kéo job), **chờ các tác vụ đang chạy hoàn tất**, rồi mới gọi `gracefulShutdown` — đó chính xác là mục đích của hook `onShutdown`.

## Chỉ số truy vấn {#query-metrics}

`getMetrics` từ `@kysera/infra/health` tổng hợp số liệu thống kê truy vấn thực tế — nhưng chỉ từ một cơ sở dữ liệu được bọc bằng `withDebug` từ [`@kysera/debug`](/vi/docs/api/debug), đây là thành phần thu thập thời gian thực thi của từng truy vấn.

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

`getMetrics` sẽ **ném ra lỗi** nếu instance không được bọc bằng `withDebug` — nếu không sẽ không có dữ liệu nào để tổng hợp. Hãy kiểm tra trước bằng `hasDatabaseMetrics(db)` khi việc bọc được áp dụng có điều kiện (ví dụ: chỉ bật ở môi trường staging).

:::

## Kết hợp toàn bộ {#putting-it-together}

Một cấu trúc khởi chạy production tối thiểu kết hợp các thành phần lại với nhau:

```typescript example standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createMetricsPool } from '@kysera/infra/pool'
import { HealthMonitor } from '@kysera/infra/health'
import { withRetry, CircuitBreaker } from '@kysera/infra/resilience'
import { registerShutdownHandlers } from '@kysera/infra/shutdown'

interface Database {
  users: { id: number; email: string; name: string }
  orders: { id: number; user_id: number; status: string }
}

const pool = new Pool({ connectionString: 'postgresql://localhost/app', max: 10 })
const metricsPool = createMetricsPool(pool)

const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })

// Periodic health checks feeding your alerting
const monitor = new HealthMonitor(db, { pool: metricsPool, intervalMs: 30_000 })
monitor.start(result => {
  if (result.status === 'unhealthy') console.error('DB unhealthy', result.errors)
})

// One breaker for the database as a dependency
const breaker = new CircuitBreaker({ threshold: 5, resetTimeMs: 60_000 })

export function resilient<T>(fn: () => Promise<T>): Promise<T> {
  return breaker.execute(() => withRetry(fn))
}

// Clean exit on SIGTERM/SIGINT
registerShutdownHandlers(db, {
  timeout: 10_000,
  onShutdown: () => {
    monitor.destroy()
  }
})
```

Mở endpoint kiểm tra sức khỏe (`/healthz` trả về 200/503 dựa trên `result.status`) và bạn sẽ có trọn vẹn vòng lặp vận hành: liveness cho orchestrator, chỉ số để hoạch định năng lực (capacity planning), khả năng chống chịu trước lỗi tạm thời và đóng kết nối sạch sẽ khi triển khai.

## Tài liệu liên quan {#related}

- [Thực hành tốt nhất](/vi/docs/guides/best-practices) — các mẫu thiết kế production tổng quát
- [Tham chiếu API @kysera/infra](/vi/docs/api/infra)
- [Tham chiếu API @kysera/debug](/vi/docs/api/debug) — ghi log và profiling truy vấn
- [Xử lý sự cố](/vi/docs/guides/troubleshooting)
