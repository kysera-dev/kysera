---
title: "生产环境运维"
description: "使用 @kysera/infra 实现健康检查、连接池指标、重试、熔断器与优雅关闭"
slug: "/zh/docs/guides/production"
locale: "zh"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# 生产环境运维 {#production-operations}

`@kysera/infra` 封装了基于数据库的服务在生产环境中所需的运维基础组件：健康检查、连接池指标、带退避的重试机制、熔断器以及优雅关闭。它没有任何第三方运行时依赖，并且可与任何 Kysely 方言配合使用。

```bash
pnpm add @kysera/infra
```

所有功能均可从包根目录导入，同时每个模块也作为子路径导出，以便进行更细粒度的按需引入：

| 子路径                     | 包含内容                                                       |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`、`performHealthCheck`、`HealthMonitor`、`getMetrics`、`hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`、`createRetryWrapper`、`isTransientError`、`CircuitBreaker`、`CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`、`isMetricsPool`                           |
| `@kysera/infra/shutdown`   | `gracefulShutdown`、`shutdownDatabase`、`registerShutdownHandlers`、`createShutdownController` |

:::warning

`CircuitBreakerError` **仅**从 `@kysera/infra/resilience` 子路径导出，不会从包根目录导出。当需要进行 `instanceof` 检查时，请从该子路径导入。

:::

## 健康检查 {#health-checks}

`checkDatabaseHealth` 会执行一条轻量级探活查询（`SELECT 1`，超时时间为 5 秒），并根据延迟对结果进行分级：低于 100&nbsp;ms 为 `healthy`，低于 500&nbsp;ms 为 `degraded`，更慢或发生任何错误时则为 `unhealthy`。

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

返回结果结构如下：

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

`performHealthCheck` 是扩展版本，接收一个配置对象（`HealthCheckOptions`）：`pool` 用于采集连接池指标，`verbose` 用于包含额外的诊断信息（`databaseVersion` 字段目前为占位符），以及自定义 `logger`。

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## 连接池指标 {#pool-metrics}

`createMetricsPool` 会包装驱动程序的连接池（不会修改原对象），并添加一个 `getMetrics()` 方法，返回 `{ total, active, idle, waiting }`。将包装后的连接池传给健康检查函数，即可在结果中获取 `poolMetrics`。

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

驱动检测在创建时执行一次：

- **`pg`**（PostgreSQL）— 来自 `totalCount` / `idleCount` / `waitingCount` 的真实指标
- **`mysql2`** — 来自内部连接列表的真实指标；`waiting` 始终为 `0`（mysql2 不暴露该字段）
- **`better-sqlite3`** — SQLite 没有连接池；报告静态单连接（`total: 1`）
- **tarn.js**（Kysely 的 `MssqlDialect` 和 knex 底层使用的连接池）— 如果你自己持有该连接池对象，则为来自 `numUsed()` / `numFree()` / `numPendingAcquires()` 的真实指标（Kysely 的 `MssqlDialect` 在内部构建 tarn 连接池且不向外暴露）
- **其他情况** — 静态占位值（`{ total: 10, idle: 0, active: 0, waiting: 0 }`）

每次返回结果都包含 `detected: boolean` —— 当数值来自已识别的连接池时为 `true`，为占位值时为 `false`。请仅基于真实的连接池饱和度设置告警，切勿对 `detected: false` 的数值触发告警。

## 持续监控 {#continuous-monitoring}

`HealthMonitor` 按固定时间间隔运行 `checkDatabaseHealth`，并将每次结果报告给回调函数。重叠的检查会被跳过（如果一次检查耗时超过了间隔时间，下一次定时触发会被丢弃而不会堆积）。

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

`HealthMonitor` 实现了 `Disposable`，因此使用显式资源管理（TypeScript 5.2+）时，它会在作用域退出时自动停止：

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## 带退避的重试 {#retry-with-backoff}

`withRetry` 会在遇到瞬态故障时使用指数退避和抖动重新执行函数：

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

`RetryOptions` 及其默认值：

| 选项           | 默认值             | 含义                                                   |
| -------------- | ------------------ | ------------------------------------------------------ |
| `maxAttempts`  | `3`                | 总尝试次数（必须至少为 1）                             |
| `delayMs`      | `1000`             | 两次尝试之间的初始延迟                                 |
| `maxDelayMs`   | `30000`            | 指数退避的延迟上限（必须 ≥ `delayMs`）                 |
| `backoff`      | `true`             | 指数退避（`delayMs * 2^attempt`）                      |
| `jitterFactor` | `0.25`             | 为每次延迟增加 ±25% 的随机抖动，避免惊群效应           |
| `shouldRetry`  | `isTransientError` | 判断某个错误是否可重试的谓词函数                       |
| `onRetry`      | —                  | 每次重试前触发的 `(attempt, error)` 回调               |

默认谓词 `isTransientError` 会根据已知的瞬态错误族检查错误的 `code`（对于 MSSQL 还会检查 `number`）：

- **网络**：`ECONNREFUSED`、`ETIMEDOUT`、`ECONNRESET`、`EPIPE`
- **PostgreSQL**：连接失败类（`08000`、`08001`、`08003`、`08004`、`08006`、`57P01`–`57P03`）、序列化失败 `40001`、死锁 `40P01`
- **MySQL**：`ER_LOCK_DEADLOCK`、`ER_LOCK_WAIT_TIMEOUT`、`ER_CON_COUNT_ERROR`、`PROTOCOL_CONNECTION_LOST`
- **SQLite**：`SQLITE_BUSY`、`SQLITE_LOCKED`
- **MSSQL**：超时（`-2`）、死锁（`1205`）、锁超时（`1222`）、连接错误（`-1`、`233`、`10054`、`10053`）

如果需要创建一个可复用的带重试函数，而不是在每个调用点进行包装，请使用 `createRetryWrapper`：

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### 重试整个事务 {#retrying-whole-transactions}

`withRetry` 重新运行的是一个*普通函数*；对于在序列化竞争中失败的事务，这样做是错误的——失败的事务已被回滚，重试必须开启一个**新事务**并重新读取当前数据。请为此使用 `withTransactionRetry`：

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

它仅重试真正需要“重新执行”的错误（`isSerializationError`）：PostgreSQL 的 `40001`/`40P01`、MySQL 的 1213/1205、MSSQL 的 1205（死锁牺牲者）以及 SQLite 的 `SQLITE_BUSY*`。连接错误被刻意排除在重试之外——在提交过程中断开的事务可能实际上已经提交，盲目重跑可能会导致重复生效。请不要在回调中放置外部副作用（如发送邮件、推送队列消息）：每次重试都会从头重新执行该回调。

## 熔断器 {#circuit-breaker}

当失败次数达到阈值时，`CircuitBreaker` 会快速失败，而不是继续冲击已经宕机的数据库。状态包括：`closed`（正常）、`open`（立即拒绝请求）、`half-open`（经过 `resetTimeMs` 后，允许一个探测请求通过；成功则闭合熔断器，失败则重新打开）。处于 `closed` 状态时的成功调用会重置连续失败计数器。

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

状态检查是同步的；状态变更则是异步的（受互斥锁保护）：

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

重试与熔断器可以自然组合——将重试放在熔断器*内部*，这样多次重试在熔断器看来只算作一次受保护的调用：

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## 优雅关闭 {#graceful-shutdown}

`gracefulShutdown` 会先运行可选的 `onShutdown` 钩子，然后调用 `db.destroy()`，并与超时时间竞争（默认 30 秒；超时后会以超时错误 reject）。`registerShutdownHandlers` 会将其绑定到进程信号上：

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

收到信号时，它会关闭数据库并以退出码 0（失败时为 1）退出。关闭期间的重复信号会被忽略。在不支持进程信号的运行时中，它会记录一条警告且不注册任何处理器——此时可使用 `createShutdownController` 进行手动控制：

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` 是对 `db.destroy()` 的简单封装，用于保持接口对称性。

### 哪些请求会被排空（哪些不会） {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` 在 `db.destroy()` 外层添加了超时控制和钩子——实际的排空行为取决于驱动程序本身：

- **正在执行的查询会完成。** `pg` 驱动的 `destroy()` 即 `pool.end()`，它会等待已借出的连接归还，而不是直接强行终止（已通过针对真实 PostgreSQL 的集成测试验证）；`mysql2` 的行为相同。
- **新查询不会被阻塞。** 开始销毁后发出的任何查询都会直接失败，并报错 "driver has already been destroyed"。关闭流程并非请求闸门。
- **`timeout` 只会触发 reject，不会取消操作。** 超时 reject 之后，底层的 `destroy()` 仍会在后台继续运行。

因此排空顺序需要由你控制：**先停止接收新请求**（关闭 HTTP 服务器、停止拉取任务），**等待正在处理的工作完成**，然后再调用 `gracefulShutdown`——这也正是 `onShutdown` 钩子的用途。

## 查询指标 {#query-metrics}

来自 `@kysera/infra/health` 的 `getMetrics` 可以聚合真实的查询统计数据——但前提是数据库实例必须使用来自 [`@kysera/debug`](/zh/docs/api/debug) 的 `withDebug` 进行过包装，因为单次查询耗时是由它采集的。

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

如果数据库实例未使用 `withDebug` 包装，`getMetrics` 会**抛出异常**——否则没有任何数据可供聚合。当包装是有条件启用时（例如仅在预发布环境开启），请使用 `hasDatabaseMetrics(db)` 进行防护检查。

:::

## 完整示例 {#putting-it-together}

一个将上述各个组件组合在一起的最小化生产环境启动引导示例：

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

将健康检查暴露为一个端点（例如 `/healthz`，根据 `result.status` 返回 200 或 503），你就拥有了完整的运维闭环：供编排器使用的存活探针、用于容量规划的指标、应对瞬态故障的韧性能力，以及在部署时干净地清理连接。

## 相关文档 {#related}

- [最佳实践](/zh/docs/guides/best-practices) — 通用生产环境模式
- [@kysera/infra API 参考](/zh/docs/api/infra)
- [@kysera/debug API 参考](/zh/docs/api/debug) — 查询日志与性能分析
- [故障排查](/zh/docs/guides/troubleshooting)
