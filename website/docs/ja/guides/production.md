---
title: "本番運用"
description: "@kysera/infra を用いたヘルスチェック、プールメトリクス、リトライ、サーキットブレーカー、グレースフルシャットダウン"
slug: "/ja/docs/guides/production"
locale: "ja"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# 本番運用 {#production-operations}

`@kysera/infra` は、データベースを利用するサービスの本番環境で必要となる運用上の構成要素（ヘルスチェック、コネクションプールメトリクス、バックオフ付きリトライ、サーキットブレーカー、グレースフルシャットダウン）をまとめたパッケージです。サードパーティのランタイム依存関係はなく、あらゆる Kysely 方言（dialect）で動作します。

```bash
pnpm add @kysera/infra
```

すべての機能はパッケージルートから利用でき、より細かい粒度でインポートできるよう各モジュールもサブパスとして公開されています。

| サブパス                   | 内容                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` はパッケージルートからはエクスポートされておらず、`@kysera/infra/resilience` サブパスから**のみ**エクスポートされます。`instanceof` チェックが必要な場合はそちらからインポートしてください。

:::

## ヘルスチェック {#health-checks}

`checkDatabaseHealth` は軽量な ping クエリ（`SELECT 1`、タイムアウト 5 秒）を実行し、レイテンシに応じて結果を分類します。100&nbsp;ms 未満は `healthy`、500&nbsp;ms 未満は `degraded`、それより遅い場合やエラー発生時は `unhealthy` となります。

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

結果の形式は次のとおりです。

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

`performHealthCheck` はオプションオブジェクト（`HealthCheckOptions`）を受け取る拡張版です。コネクションメトリクス用の `pool`、追加の診断情報を含める `verbose`（現在 `databaseVersion` フィールドはプレースホルダーです）、およびカスタムの `logger` を指定できます。

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## プールメトリクス {#pool-metrics}

`createMetricsPool` はドライバーのコネクションプールを（変更を加えずに）ラップし、`{ total, active, idle, waiting }` を返す `getMetrics()` メソッドを追加します。ラップしたプールをヘルスチェック関数に渡すと、結果に `poolMetrics` が含まれるようになります。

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

ドライバーの検出は作成時に一度だけ行われます。

- **`pg`**（PostgreSQL）— `totalCount` / `idleCount` / `waitingCount` から実際のメトリクスを取得します
- **`mysql2`** — 内部のコネクションリストから実際のメトリクスを取得します。`waiting` は常に `0` になります（mysql2 が公開していないため）
- **`better-sqlite3`** — SQLite にはプーリングがないため、静的な単一コネクション（`total: 1`）を報告します
- **tarn.js**（Kysely の `MssqlDialect` や knex の背後で使われるプール）— プールオブジェクト自体を保持している場合は、`numUsed()` / `numFree()` / `numPendingAcquires()` から実際のメトリクスを取得します（Kysely の `MssqlDialect` は内部で tarn プールを構築するため公開されません）
- **その他** — 静的なプレースホルダー値（`{ total: 10, idle: 0, active: 0, waiting: 0 }`）を返します

すべての結果には `detected: boolean` が含まれます。認識されたプールから取得された数値の場合は `true`、プレースホルダー値の場合は `false` です。アラートは実際の飽和状態に対して設定し、`detected: false` の数値には設定しないでください。

## 継続的モニタリング {#continuous-monitoring}

`HealthMonitor` は一定間隔で `checkDatabaseHealth` を実行し、各結果をコールバックに報告します。重複するチェックはスキップされます（チェックが実行間隔を超過した場合、次のティックは積み重ねられずに破棄されます）。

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

`HealthMonitor` は `Disposable` を実装しているため、明示的リソース管理（TypeScript 5.2 以降）を用いるとスコープを抜ける際に自動で停止します。

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## バックオフ付きリトライ {#retry-with-backoff}

`withRetry` は、一時的な失敗が発生した際に関数を指数バックオフとジッター付きで再実行します。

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

`RetryOptions` とそのデフォルト値は以下のとおりです。

| オプション     | デフォルト         | 意味                                                   |
| -------------- | ------------------ | ------------------------------------------------------ |
| `maxAttempts`  | `3`                | 総試行回数（1 以上である必要があります）               |
| `delayMs`      | `1000`             | 試行間の初期遅延時間                                   |
| `maxDelayMs`   | `30000`            | 指数バックオフの上限（`delayMs` 以上である必要があります） |
| `backoff`      | `true`             | 指数バックオフ（`delayMs * 2^attempt`）                |
| `jitterFactor` | `0.25`             | サンダリングハード現象を避けるため各遅延を ±25% ランダム化 |
| `shouldRetry`  | `isTransientError` | エラーがリトライ可能かどうかを判定する述語関数         |
| `onRetry`      | —                  | 各リトライの前に呼ばれる `(attempt, error)` コールバック |

デフォルトの述語関数 `isTransientError` は、エラーの `code`（および MSSQL の場合は `number`）を既知の一時的エラー群と照合します。

- **ネットワーク**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: 接続障害クラス（`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`）、シリアライゼーション失敗 `40001`、デッドロック `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: タイムアウト（`-2`）、デッドロック（`1205`）、ロックタイムアウト（`1222`）、接続エラー（`-1`, `233`, `10054`, `10053`）

呼び出し箇所をラップする代わりに再利用可能なリトライ関数を作成するには、`createRetryWrapper` を使用します。

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### トランザクション全体のリトライ {#retrying-whole-transactions}

`withRetry` は*関数*を再実行しますが、シリアライゼーション競合に負けたトランザクションに対しては適切ではありません。失敗したトランザクションはロールバックされるため、リトライでは最新データを再読み込みする**新しいトランザクション**を開始する必要があります。そのような場合は `withTransactionRetry` を使用してください。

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

この関数は、真に「再実行すべき」エラー（`isSerializationError`）のみをリトライします。対象は PostgreSQL の `40001`/`40P01`、MySQL の 1213/1205、MSSQL の 1205（デッドロックの被害トランザクション）、SQLite の `SQLITE_BUSY*` です。接続エラーは意図的にリトライ**されません**。コミット途中で切断されたトランザクションはすでにコミットされている可能性があり、無条件に再実行すると二重適用される恐れがあるためです。外部への副作用（メール送信、キューへのパブリッシュなど）はコールバックの外に出してください。試行のたびにコールバックは先頭から再実行されます。

## サーキットブレーカー {#circuit-breaker}

`CircuitBreaker` は、すでにダウンしているデータベースに負荷をかけ続けるのではなく、失敗回数がしきい値に達した時点で即座にフェイルファストします。状態は `closed`（通常）、`open`（即座に拒否）、`half-open`（`resetTimeMs` 経過後、1 件のプローブリクエストを通過させ、成功すればクローズ、失敗すれば再びオープン）の 3 つです。`closed` 状態で成功すると、連続失敗カウンターがリセットされます。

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

状態の参照は同期的に行われ、状態の変更は非同期（ミューテックスで保護）で行われます。

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

リトライとサーキットブレーカーは自然に組み合わせられます。ブレーカーの*内側*でリトライを行うことで、一連のリトライが 1 回の保護された呼び出しとしてカウントされます。

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## グレースフルシャットダウン {#graceful-shutdown}

`gracefulShutdown` は、任意の `onShutdown` フックを実行した後に `db.destroy()` を実行し、タイムアウト（デフォルト 30 秒、超過時はタイムアウトエラーで reject）と競合させます。`registerShutdownHandlers` はこれをプロセスシグナルに接続します。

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

シグナルを受信するとデータベースをクローズし、終了コード 0（失敗時は 1）で終了します。シャットダウン中に重複して受信したシグナルは無視されます。プロセスシグナルをサポートしないランタイムでは警告をログに出力し、何も登録しません。そのような環境で手動制御を行うには `createShutdownController` を使用してください。

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` は、対称性のために用意されたシンプルな `db.destroy()` ラッパーです。

### 実際にドレインされるもの（とされないもの） {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` は `db.destroy()` の周囲にタイムアウトとフックを追加するものであり、ドレイン処理自体はドライバーの挙動に依存します。

- **実行中のクエリは完了します。** `pg` ドライバーの `destroy()` は `pool.end()` であり、チェックアウト済みのコネクションを強制終了せず完了を待ちます（実際の PostgreSQL に対する統合テストで確認済み）。`mysql2` も同様に動作します。
- **新しいクエリはブロックされません。** destroy 開始後に発行されたクエリは「driver has already been destroyed」で失敗します。シャットダウン処理自体はリクエストゲートではありません。
- **`timeout` は reject するだけで、キャンセルはしません。** タイムアウトによる reject 後も、背後の `destroy()` はバックグラウンドで続行されます。

したがって、ドレインの順序はアプリケーション側で制御する必要があります。**まず新規受付を停止し**（HTTP サーバーのクローズ、ジョブの取得停止）、**実行中の処理の完了を待機（await）してから** `gracefulShutdown` を呼び出してください。`onShutdown` フックはまさにそのための仕組みです。

## クエリメトリクス {#query-metrics}

`@kysera/infra/health` の `getMetrics` は実際のクエリ統計を集計しますが、これはクエリごとのタイミング情報を収集する [`@kysera/debug`](/ja/docs/api/debug) の `withDebug` でラップされたデータベースに対してのみ機能します。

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

インスタンスが `withDebug` でラップされていない場合、`getMetrics` は集計対象が存在しないため**例外をスローします**。ラップが条件付き（例: ステージング環境でのみ有効化）である場合は、`hasDatabaseMetrics(db)` でガードしてください。

:::

## 組み合わせた実装例 {#putting-it-together}

各要素を組み合わせた最小限の本番環境向けブートストラップ例です。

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

ヘルスチェックをエンドポイント（`result.status` に基づいて 200/503 を返す `/healthz`）として公開すれば、オーケストレーター向けの Liveness 確認、キャパシティプランニング用のメトリクス、一時的な障害へのレジリエンス、デプロイ時のクリーンなコネクション終了という一連の仕組みが整います。

## 関連項目 {#related}

- [ベストプラクティス](/ja/docs/guides/best-practices) — 一般的な本番運用パターン
- [@kysera/infra API リファレンス](/ja/docs/api/infra)
- [@kysera/debug API リファレンス](/ja/docs/api/debug) — クエリのロギングとプロファイリング
- [トラブルシューティング](/ja/docs/guides/troubleshooting)
