---
title: "@kysera/infra"
description: "インフラストラクチャユーティリティ API リファレンス"
slug: "/ja/docs/api/infra"
locale: "ja"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Kysera 向けのインフラストラクチャユーティリティ — ヘルスモニタリング、レジリエンスパターン、グレースフルシャットダウンを提供します。

## インストール {#installation}

```bash
npm install @kysera/infra kysely
```

## 概要 {#overview}

**依存関係:** @kysera/core（peer: kysely >=0.29.0）

:::info{title="パッケージ種別"}
これはインフラストラクチャおよびレジリエンス機能を提供する**ユーティリティパッケージ**です。Repository/DAL パターンには含まれず、Kysely インスタンスと直接連携して動作します。
:::

## モジュールエクスポート {#module-exports}

すべての機能はパッケージルートから利用でき、さらにピンポイントなインポート用に 4 つのサブパスエクスポートも提供されています。

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` は `@kysera/infra/resilience` サブパスからのみエクスポートされており、パッケージルートからはエクスポート**されません**。
:::

## 主な機能 {#key-features}

- **ヘルスモニタリング** - レイテンシ計測を伴うデータベース接続チェック
- **リトライロジック** - 指数バックオフによる自動リトライ
- **トランザクションリトライ** - シリアライズ失敗やデッドロック時にトランザクション全体を再実行
- **サーキットブレーカー** - カスケード障害の防止
- **グレースフルシャットダウン** - データベース接続のクリーンな終了処理
- **プールメトリクス** - コネクションプールの監視（`pg`、`mysql2`、`better-sqlite3`、tarn に対応。その他のプールでは `detected: false` フラグ付きの静的なプレースホルダー値を返します）

## クイックスタート {#quick-start}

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

## ヘルスモニタリング {#health-monitoring}

### 基本的なヘルスチェック {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**ヘルスステータスレベル:**

- `healthy` - レイテンシ < 100ms
- `degraded` - レイテンシ 100〜500ms
- `unhealthy` - レイテンシ > 500ms または接続失敗

### プールメトリクス付き {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### 拡張ヘルスチェック {#extended-health-check}

`performHealthCheck` は、`checkDatabaseHealth` をオプションオブジェクトおよび verbose モードでラップします。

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

### 継続的なモニタリング {#continuous-monitoring}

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

`HealthMonitor` は `Disposable` を実装しているため、明示的リソース管理（`using`）で利用できます。

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### データベースメトリクス {#database-metrics}

`getMetrics` は、`@kysera/debug` の `withDebug()` でラップされたデータベースから実際のクエリ統計情報を集計します。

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
`getMetrics` は `withDebug` でラップされたデータベースでの**み**動作します。それ以外の場合はエラーをスローします。データベースインスタンスがメトリクスを追跡しているかどうかを確認するには、`hasDatabaseMetrics(db)` 型ガードを使用してください。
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

## レジリエンスパターン {#resilience-patterns}

### 指数バックオフによるリトライ {#retry-with-exponential-backoff}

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

**認識される一時的エラー:**

- ネットワーク: `ECONNREFUSED`、`ETIMEDOUT`、`ECONNRESET`、`EPIPE`
- PostgreSQL: `57P03`、`08006`、`40001`、`40P01`（デッドロック）
- MySQL: `ER_LOCK_DEADLOCK`、`ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`、`SQLITE_LOCKED`

### 再利用可能なリトライラッパー {#reusable-retry-wrapper}

`createRetryWrapper` は関数を一度ラップし、呼び出しのたびに同じオプションでリトライを実行します。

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

### トランザクションリトライ（シリアライズ失敗とデッドロック） {#transaction-retry-serialization-failures--deadlocks}

`SERIALIZABLE`/`REPEATABLE READ` 分離レベル下、または 2 つのトランザクションがデッドロックした際、データベースは片方をアボートし、**アプリケーション**側での再実行を期待します。`withTransactionRetry` は試行ごとに**新しいトランザクション**内でコールバック全体を再実行するため、アボートされた試行によって部分的な書き込みが残ることはなく、リトライ時には最新のデータが参照されます。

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

**リトライ対象のエラーコード**（デフォルトの `shouldRetry: isSerializationError` による）:

| 方言 | コード |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | エラー番号 1205（deadlock victim） |
| SQLite | `SQLITE_BUSY`（`SQLITE_BUSY_*` バリアントを含む） |

ラップされたエラーの `cause` チェーンを（最大 5 階層まで）辿ります。
`isSerializationError` は意図的に `isTransientError` よりも**狭い範囲**に限定されています。コミット途中で中断されたトランザクションはすでにコミットされている可能性があるため、再実行が自動的に安全とは言えず、接続断は除外されます。

Kysely 0.29.10 では、ドライバーエラーをすでにコミット済みとしてマークできます。`withRetry` と `withTransactionRetry` はどちらも、ラッパーがリトライ可能なコードを保持している場合やカスタムの `shouldRetry` が true を返す場合を含め、再試行せずにそのエラーをそのまま伝播させます。エラーをラップする際は、元の例外を `cause` に保持してください。ガードは `cause` と `AggregateError.errors` の両方をチェックします。読み取り不能または循環しているエラーグラフ、あるいは 32 エントリを超えるエラーグラフもリトライをブロックします。コミット結果が不明な場合は、別の書き込みを送信する前に結果を照合してください。

競合の特性に合わせて、デフォルト値は `withRetry` と異なります:
`delayMs: 100`、`maxDelayMs: 2000`（指数バックオフ + ジッターあり）、`maxAttempts: 3`。

コールバックに関する 2 つのルール:

1. **再実行に対して安全であること。** 外部への副作用（キューへのパブリッシュ、HTTP 呼び出しなど）はコールバックの外に置くか、べき等にしてください。
2. **分離レベルが必要な場合はコールバック内で設定すること** — 最初のステートメントとして `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`（または `REPEATABLE READ`）を発行してください。各リトライは完全に新しいトランザクションとして実行されるため、リトライのたびに分離レベルが再適用されます。

`Kysely<DB>` と `KyseraExecutor<DB>` の両方で動作します — `db.transaction().execute(fn)` を呼び出すだけなので、プラグインでラップされたエグゼキューターもすべての試行内でプラグインを有効なまま維持します。

### サーキットブレーカー {#circuit-breaker}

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

**サーキットの状態:**

- `closed` - 通常動作
- `open` - 失敗が多すぎる状態。リクエストは即座に失敗します
- `half-open` - 復旧テスト中。1 つのリクエストのみ許可します

**並行性に関する契約:**
- `execute()`、`reset()`、`forceOpen()` は内部ミューテックスを通じて状態遷移をシリアライズします — そのためこれらは非同期メソッドになっています
- `getState()`、`isOpen()`、`isClosed()` は同期的なスナップショット読み取りです（JavaScript はシングルスレッドであるため、読み取りはアトミックでありミューテックスは不要です）
- 複数の並行リクエスト間で安全に使用できます

**CircuitBreakerError:**

`execute()` は、サーキットが open のとき（`'Circuit breaker is open'`）または half-open のテストリクエストがすでに実行中のとき（`'Circuit breaker is testing recovery'`）に `CircuitBreakerError` でリジェクトされます。これは `@kysera/core` の `DatabaseError` を継承しており、`@kysera/infra/resilience` サブパスからのみエクスポートされます。

### レジリエンスの組み合わせ {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## コネクションプールメトリクス {#connection-pool-metrics}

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

プール種別は作成時に一度だけ検出されます。認識されるプールは `pg`（PostgreSQL）、`mysql2`、`better-sqlite3`、および **tarn.js**（kysely の `MssqlDialect` や knex が使用するプールで、公開されている `numUsed()`/`numFree()`/`numPendingAcquires()` カウンターによって検出されます。tarn は `end()` の代わりに `destroy()` を持つため、渡す際は `DatabasePool` にキャストしてください）です。

すべての結果には `detected` フラグが含まれており、ダッシュボードで実データとスタブ値を区別できます。

- 認識されたプール → `detected: true` を伴う実際のカウンター値
- その他のプール種別 → 静的なプレースホルダー `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — これらは実際の使用率ではなく「不明（unknown）」として扱ってください

MSSQL に関する注意: kysely の `MssqlDialect` は内部で tarn プールを構築し外部に公開しないため、一般的な kysely MSSQL 構成では `createMetricsPool` に渡せるプールオブジェクトが存在しません。tarn のメトリクスを取得できるのは、tarn プールを自分で構築するか別途保持している場合のみです。

## グレースフルシャットダウン {#graceful-shutdown}

### 自動シグナルハンドラー {#automatic-signal-handlers}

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

### 手動シャットダウン {#manual-shutdown}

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

### シャットダウンコントローラー {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### ドレインセマンティクス {#drain-semantics}

`gracefulShutdown` が実際に行う処理: `onShutdown` フックを実行し、その後 `db.destroy()` を呼び出して、その全体を `timeout` と競合（race）させます。したがって、ドレイン時の挙動は Kysera ではなく**ドライバーの** destroy 実装に依存します。

- **実行中のクエリ: 強制終了されず、ドレインされます。** `pg` ドライバーの場合、`destroy()` は `pool.end()` であり、チェックアウト済みの接続が返却されるまで待機します — すでに実行中のクエリは正常に完了し、その終了後にシャットダウンが解決されます（実際の PostgreSQL に対する結合テストで検証済み）。`mysql2` の `pool.end()` も同様に動作します。
- **新規の作業: ゲート（遮断）されません。** シャットダウン進行中に他のコードがクエリを発行するのを防ぐ仕組みはないため、間に合わなかったクエリは "driver has already been destroyed" で失敗します。コントローラーの `isShuttingDown()` は確認できるフラグであり、ゲートではありません。
- **タイムアウト時: キャンセルされず、リジェクトされます。** ドレインに `timeout` より長くかかった場合、`gracefulShutdown` はリジェクトされますが、`db.destroy()` 自体はバックグラウンドで実行され続けます（Promise の race ではキャンセルできないため）。

クリーンなドレインを実現するパターンは、**受け入れ停止 → 実行中処理の完了待機 → プールのシャットダウン**です。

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

## API リファレンス {#api-reference}

### ヘルスチェック関連の型 {#health-types}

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

`GetMetricsOptions`、`MetricsResult`、および `hasDatabaseMetrics` 型ガードについては、[データベースメトリクス](#database-metrics)を参照してください。

### レジリエンス関連の型 {#resilience-types}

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

### CircuitBreaker クラス {#circuitbreaker-class}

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

### プール関連の型 {#pool-types}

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

### シャットダウン関連の型 {#shutdown-types}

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

## ベストプラクティス {#best-practices}

1. **本番環境では常にヘルスモニタリングを使用する**
2. **最大限のレジリエンスを得るためにリトライとサーキットブレーカーを組み合わせる**
3. **SLA に合わせた適切なタイムアウトを設定する**
4. **コネクション枯渇を防ぐためにプールメトリクスを監視する**
5. **リークを防ぐためにシャットダウンハンドラーを早い段階で登録する**
