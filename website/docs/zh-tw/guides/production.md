---
title: "生產環境維運"
description: "使用 @kysera/infra 進行健康檢查、連線池指標、重試、斷路器與優雅關閉"
slug: "/zh-tw/docs/guides/production"
locale: "zh-tw"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# 生產環境維運 {#production-operations}

`@kysera/infra` 封裝了資料庫驅動服務在生產環境中所需的各項維運元件：健康檢查、連線池指標、退避重試、斷路器與優雅關閉。它沒有任何第三方執行期相依套件，且適用於任何 Kysely dialect。

```bash
pnpm add @kysera/infra
```

所有功能皆可從套件根路徑匯入，同時每個模組也以子路徑（subpath）形式匯出，方便進行更細粒度的引用：

| 子路徑 | 內容 |
| --- | --- |
| `@kysera/infra/health` | `checkDatabaseHealth`、`performHealthCheck`、`HealthMonitor`、`getMetrics`、`hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`、`createRetryWrapper`、`isTransientError`、`CircuitBreaker`、`CircuitBreakerError` |
| `@kysera/infra/pool` | `createMetricsPool`、`isMetricsPool` |
| `@kysera/infra/shutdown` | `gracefulShutdown`、`shutdownDatabase`、`registerShutdownHandlers`、`createShutdownController` |

:::warning

`CircuitBreakerError` **僅**從 `@kysera/infra/resilience` 子路徑匯出，並未從套件根路徑匯出。當您需要使用 `instanceof` 進行檢查時，請從該子路徑匯入。

:::

## 健康檢查 {#health-checks}

`checkDatabaseHealth` 會執行輕量的 ping 查詢（`SELECT 1`，逾時時間為 5 秒），並依延遲時間對結果進行分類：小於 100&nbsp;ms 為 `healthy`，小於 500&nbsp;ms 為 `degraded`，更慢或發生任何錯誤則為 `unhealthy`。

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

回傳結果結構如下：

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

`performHealthCheck` 是進階變體，可接收選項物件（`HealthCheckOptions`）：`pool` 用於取得連線池指標、`verbose` 用於包含額外診斷資訊（`databaseVersion` 欄位目前為預留值），以及自訂的 `logger`。

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## 連線池指標 {#pool-metrics}

`createMetricsPool` 會包裝驅動程式的連線池（不會變更原物件），並新增 `getMetrics()` 方法以回傳 `{ total, active, idle, waiting }`。將包裝後的連線池傳入健康檢查函式，即可在結果中取得 `poolMetrics`。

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

驅動程式偵測僅會在建立時執行一次：

- **`pg`**（PostgreSQL）— 從 `totalCount` / `idleCount` / `waitingCount` 取得真實指標
- **`mysql2`** — 從內部連線清單取得真實指標；`waiting` 固定為 `0`（mysql2 未公開此數值）
- **`better-sqlite3`** — SQLite 沒有連線池機制；回報靜態的單一連線（`total: 1`）
- **tarn.js**（Kysely 的 `MssqlDialect` 與 knex 背後的連線池）— 若您自行持有該連線池物件，可從 `numUsed()` / `numFree()` / `numPendingAcquires()` 取得真實指標（Kysely 的 `MssqlDialect` 會在內部建立 tarn 連線池且不會對外公開）
- **其他類型** — 回傳靜態預留值（`{ total: 10, idle: 0, active: 0, waiting: 0 }`）

每個結果都會包含 `detected: boolean`——當數據來自可辨識的連線池時為 `true`，若為預留值則為 `false`。請針對真實的飽和度設定告警，切勿依據 `detected: false` 的數值觸發告警。

## 持續監控 {#continuous-monitoring}

`HealthMonitor` 會依固定間隔執行 `checkDatabaseHealth`，並將每次結果回報給回呼函式。重疊的檢查會自動略過（若單次檢查執行時間超過間隔，下一個週期會直接捨棄而不會堆疊排程）。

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

`HealthMonitor` 實作了 `Disposable`，因此在支援明確資源管理（TypeScript 5.2+）的環境中，離開作用域時會自動停止監控：

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## 指數退避重試 {#retry-with-backoff}

`withRetry` 會在發生暫時性錯誤時，透過指數退避（exponential backoff）與隨機抖動（jitter）重新執行函式：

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

`RetryOptions` 及其預設值如下：

| 選項 | 預設值 | 說明 |
| --- | --- | --- |
| `maxAttempts` | `3` | 總嘗試次數（必須至少為 1） |
| `delayMs` | `1000` | 每次嘗試之間的初始延遲時間 |
| `maxDelayMs` | `30000` | 指數退避的延遲上限（必須 ≥ `delayMs`） |
| `backoff` | `true` | 是否啟用指數退避（`delayMs * 2^attempt`） |
| `jitterFactor` | `0.25` | 對每次延遲加入 ±25% 的隨機變化，以避免驚群效應 |
| `shouldRetry` | `isTransientError` | 判斷錯誤是否可重試的述詞函式 |
| `onRetry` | — | 每次重試前觸發的 `(attempt, error)` 回呼函式 |

預設述詞函式 `isTransientError` 會比對錯誤的 `code`（針對 MSSQL 則包含 `number`），檢查是否屬於已知的暫時性錯誤類型：

- **網路錯誤**：`ECONNREFUSED`、`ETIMEDOUT`、`ECONNRESET`、`EPIPE`
- **PostgreSQL**：連線失敗類別（`08000`、`08001`、`08003`、`08004`、`08006`、`57P01`–`57P03`）、序列化失敗 `40001`、死鎖 `40P01`
- **MySQL**：`ER_LOCK_DEADLOCK`、`ER_LOCK_WAIT_TIMEOUT`、`ER_CON_COUNT_ERROR`、`PROTOCOL_CONNECTION_LOST`
- **SQLite**：`SQLITE_BUSY`、`SQLITE_LOCKED`
- **MSSQL**：逾時（`-2`）、死鎖（`1205`）、鎖定逾時（`1222`）、連線錯誤（`-1`、`233`、`10054`、`10053`）

若想建立可重複使用的重試函式而非在每個呼叫處手動包裝，請使用 `createRetryWrapper`：

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### 重試整個交易 {#retrying-whole-transactions}

`withRetry` 只會重新執行單一*函式*；這對於因序列化競態而失敗的交易並不適用——失敗的交易已經回滾，重試時必須開啟一個**全新的交易**以重新讀取最新資料。請改用 `withTransactionRetry` 來處理此情境：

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

它僅會重試真正需要「重新執行」的錯誤（`isSerializationError`）：PostgreSQL 的 `40001`/`40P01`、MySQL 的 `1213`/`1205`、MSSQL 的 `1205`（死鎖犧牲者），以及 SQLite 的 `SQLITE_BUSY*`。連線錯誤刻意**不會**進行重試——在提交中途斷線的交易可能已經完成提交，盲目重新執行可能會導致重複套用。請勿在回呼函式中放入外部副作用（如寄送電子郵件、發布佇列訊息），因為每次重試都會從頭重新執行整個回呼。

## 斷路器 {#circuit-breaker}

`CircuitBreaker` 會在錯誤次數達到門檻後快速失敗，避免持續對已經中斷的資料庫發送請求。狀態包含：`closed`（正常運作）、`open`（立即拒絕請求）、`half-open`（經過 `resetTimeMs` 後允許單一探測請求通過；成功則關閉斷路器，失敗則重新開啟）。在 `closed` 狀態下請求成功會重設連續失敗計數器。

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

狀態檢查為同步操作；狀態變更則為非同步操作（受互斥鎖保護）：

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

重試與斷路器可自然組合——將重試放在斷路器*內部*，使多次重試被視為一次受保護的呼叫：

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## 優雅關閉 {#graceful-shutdown}

`gracefulShutdown` 會先執行選用的 `onShutdown` 勾點函式，接著執行 `db.destroy()`，並與逾時時間競速（預設 30 秒；若逾時則拒絕並拋出逾時錯誤）。`registerShutdownHandlers` 則可將此流程綁定至處理程序訊號：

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

收到訊號時會關閉資料庫並以結束代碼 0 結束程序（失敗時則為 1）。關閉期間收到的重複訊號會被忽略。在未支援處理程序訊號的執行環境中，它會記錄警告且不註冊任何處理程式——此時請使用 `createShutdownController` 進行手動控制：

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` 則是為了介面一致性而提供的純粹 `db.destroy()` 包裝函式。

### 實際會排空哪些操作（與不會排空哪些） {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` 僅在 `db.destroy()` 外層加上逾時控制與勾點函式——實際的連線排空（draining）取決於驅動程式的行為：

- **執行中的查詢會完成。** `pg` 驅動程式的 `destroy()` 對應 `pool.end()`，它會等待已借出的連線完成而非直接終止（此行為已透過對真實 PostgreSQL 的整合測試驗證）；`mysql2` 的行為亦同。
- **新查詢不會被阻擋。** 在開始銷毀後發出的任何查詢都會失敗，並出現「driver has already been destroyed」錯誤。關閉流程本身並不是請求閘門。
- **`timeout` 只會拒絕 Promise，不會取消操作。** 在發生逾時拒絕後，底層的 `destroy()` 仍會在背景繼續執行。

因此排空順序須由您的應用程式負責控制：**先停止接收新請求**（關閉 HTTP 伺服器、停止拉取工作任務），**等待所有執行中的作業完成**，最後再呼叫 `gracefulShutdown`——這正是 `onShutdown` 勾點函式的用途。

## 查詢指標 {#query-metrics}

來自 `@kysera/infra/health` 的 `getMetrics` 會彙整真實的查詢統計資料——但前提是資料庫執行個體必須先透過 [`@kysera/debug`](/zh-tw/docs/api/debug) 的 `withDebug` 進行包裝，由其負責收集每次查詢的執行時間。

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

若資料庫執行個體未經過 `withDebug` 包裝，呼叫 `getMetrics` 將會**拋出錯誤**——因為沒有任何資料可供彙整。當包裝是條件式啟用時（例如僅在預備環境啟用），請先使用 `hasDatabaseMetrics(db)` 進行檢查。

:::

## 完整整合範例 {#putting-it-together}

以下是一個結合上述元件的精簡生產環境啟動範例：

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

將健康檢查公開為端點（`/healthz` 依據 `result.status` 回傳 200 或 503），您就具備了完整的維運閉環：供編排系統使用的存活探針、用於容量規劃的指標、因應暫時性故障的韌性機制，以及在部署時乾淨釋放連線的關閉流程。

## 相關資源 {#related}

- [最佳實踐](/zh-tw/docs/guides/best-practices) — 一般生產環境模式
- [@kysera/infra API 參考](/zh-tw/docs/api/infra)
- [@kysera/debug API 參考](/zh-tw/docs/api/debug) — 查詢日誌與效能分析
- [疑難排解](/zh-tw/docs/guides/troubleshooting)
