---
title: "@kysera/debug"
description: "デバッグユーティリティ API リファレンス"
slug: "/ja/docs/api/debug"
locale: "ja"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Kysera 向けのデバッグユーティリティです — クエリロギング、プロファイリング、SQL フォーマット、パフォーマンス分析を提供します。

## インストール {#installation}

```bash
npm install @kysera/debug
```

## 概要 {#overview}

**依存関係:** @kysera/core（peer: kysely >=0.29.0）

:::info{title="パッケージの種類"}
これはデバッグおよびモニタリング機能を提供する**ユーティリティパッケージ**です。Repository/DAL パターンには含まれず、Kysely インスタンスを直接ラップします。
:::

## 主な機能 {#key-features}

- **クエリロギング** - SQL クエリと実行時間の自動ロギング
- **パフォーマンスメトリクス** - クエリのパフォーマンスデータの収集と分析
- **スロークエリ検出** - 遅いデータベースクエリの特定とアラート通知
- **SQL フォーマット** - 可読性を高めるための SQL の整形とハイライト表示
- **クエリプロファイリング** - 統計情報を用いた詳細なパフォーマンス分析
- **循環バッファ** - メモリ効率の高いメトリクス保存

## クイックスタート {#quick-start}

```typescript
import { Kysely } from 'kysely'
import { withDebug } from '@kysera/debug'

// Wrap your database with debug capabilities
const debugDb = withDebug(db)

// Execute queries - they're automatically logged and timed
await debugDb.selectFrom('users').selectAll().execute()

// Get collected metrics
const metrics = debugDb.getMetrics()
console.log(`Executed ${metrics.length} queries`)
```

## withDebug() {#withdebug}

Kysely データベースインスタンスをデバッグ機能でラップします。

```typescript
const debugDb = withDebug(db, {
  logQuery: true,
  logParams: true,
  slowQueryThreshold: 100,
  maxMetrics: 1000,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query detected: ${duration}ms`)
  }
})
```

### DebugOptions {#debugoptions}

```typescript
interface DebugOptions {
  logQuery?: boolean // Log query SQL (default: true)
  logParams?: boolean // Log query parameters (default: false)
  slowQueryThreshold?: number // Threshold in ms (default: 100)
  onSlowQuery?: (sql: string, duration: number) => void
  logger?: KyseraLogger // Custom logger
  maxMetrics?: number // Max metrics in buffer (default: 1000)
}
```

:::caution{title="クエリデータ"}
`logParams: false` はパラメータのロギングを抑制しますが、インメモリのメトリクスバッファにはバインド値が引き続き含まれます。生のメトリクスを共有ログへエクスポートしないでください。通常の SQL ログを出力しないようにするには `logQuery: false` を設定し、スロークエリの SQL も保護する必要がある場合は安全な `onSlowQuery` コールバックを指定してください。
:::

`logParams: true` の場合、bigint 値は10進数文字列としてログに記録されます。循環参照や例外をスローする `toJSON` フックは `<unserializable>` として出力されます。診断ロガーやスロークエリコールバックが例外をスローまたは reject しても、完了したデータベース操作が失敗になることはありません。

### DebugDatabase メソッド {#debugdatabase-methods}

```typescript
interface DebugDatabase<DB> extends Kysely<DB> {
  getMetrics(): QueryMetrics[] // Get all collected metrics
  clearMetrics(): void // Clear collected metrics
}
```

### QueryMetrics {#querymetrics}

```typescript
interface QueryMetrics {
  sql: string // SQL query string
  params?: unknown[] // Query parameters
  duration: number // Execution time in ms
  timestamp: number // When query was executed
}
```

## QueryProfiler {#queryprofiler}

詳細なパフォーマンス分析のための高度なプロファイラーです。

```typescript standalone
import { QueryProfiler } from '@kysera/debug'

const profiler = new QueryProfiler({ maxQueries: 500 })

// Record queries
profiler.record({
  sql: 'SELECT * FROM users WHERE id = $1',
  params: [123],
  duration: 10.5,
  timestamp: Date.now()
})

// Get summary
const summary = profiler.getSummary()
console.log(`Total: ${summary.totalQueries}`)
console.log(`Average: ${summary.averageDuration.toFixed(2)}ms`)
console.log(`Slowest: ${summary.slowestQuery?.duration.toFixed(2)}ms`)

// Get slow queries
const slowQueries = profiler.getSlowQueries(50)

// Get top 10 slowest
const top10 = profiler.getSlowestQueries(10)

// Get count of recorded queries
console.log(`Recorded: ${profiler.count} queries`)

// Clear all recorded queries
profiler.clear()
```

### ProfilerOptions {#profileroptions}

```typescript
interface ProfilerOptions {
  maxQueries?: number // Max queries kept in memory (default: 1000)
}
```

上限に達すると、最も古い記録クエリが上書きされます（内部で [CircularBuffer](#circularbuffer) を使用しています）。

### QueryProfiler メソッド {#queryprofiler-methods}

| メソッド                    | 戻り値            | 説明                                           |
| --------------------------- | ----------------- | ---------------------------------------------- |
| `record(metrics)`           | `void`            | クエリの実行を記録します                       |
| `getSummary()`              | `ProfilerSummary` | 集計された統計情報を取得します                 |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | しきい値（ms）より遅いクエリを取得します       |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | 最も遅い上位 N 件のクエリを取得します          |
| `clear()`                   | `void`            | 記録されたすべてのクエリをクリアします         |
| `count` (getter)            | `number`          | 記録されたクエリ数を取得します                 |

### ProfilerSummary {#profilersummary}

```typescript
interface ProfilerSummary {
  totalQueries: number
  totalDuration: number
  averageDuration: number
  slowestQuery: QueryMetrics | null
  fastestQuery: QueryMetrics | null
  queries: QueryMetrics[]
}
```

## CircularBuffer {#circularbuffer}

メトリクス保存の基盤となっている固定サイズのリングバッファは、単体利用向けにもエクスポートされています。満杯になると最も古いエントリが上書きされます。

```typescript standalone
import { CircularBuffer } from '@kysera/debug'

const buffer = new CircularBuffer<number>(3)

buffer.add(1)
buffer.add(2)
buffer.add(3)
buffer.add(4) // Overwrites oldest (1)

buffer.getOrdered() // [2, 3, 4] - chronological order
buffer.getRaw() // Storage order (not chronological)
buffer.size // 3 (current item count)
buffer.capacity // 3 (maximum size)
buffer.isFull // true
buffer.isEmpty // false
buffer.clear() // Remove all items
```

### CircularBuffer API {#circularbuffer-api}

| メンバー           | 戻り値    | 説明                                                         |
| ------------------ | --------- | ------------------------------------------------------------ |
| `add(item)`        | `void`    | アイテムを追加し、満杯の場合は最も古いものを上書きします - O(1) |
| `getOrdered()`     | `T[]`     | 時系列順のアイテムのコピーを取得します - O(n)                |
| `getRaw()`         | `T[]`     | 格納順のアイテムのコピーを取得します - O(n)                  |
| `clear()`          | `void`    | すべてのアイテムを削除します                                 |
| `size` (getter)    | `number`  | 現在のアイテム数                                             |
| `capacity` (getter)| `number`  | 最大アイテム数                                               |
| `isFull` (getter)  | `boolean` | バッファが容量上限に達しているかどうか                       |
| `isEmpty` (getter) | `boolean` | バッファにアイテムがないかどうか                             |

`maxSize` が正の整数でない場合、コンストラクタは例外をスローします。

## SQL フォーマット関数 {#sql-formatting-functions}

### formatSQL() {#formatsql}

主要なキーワードの前に改行を入れて SQL をフォーマットします。

```typescript standalone
import { formatSQL } from '@kysera/debug'

const sql = 'SELECT id, name FROM users WHERE active = true ORDER BY name'
console.log(formatSQL(sql))
// SELECT id, name
// FROM users
// WHERE active = true
// ORDER BY name
```

### formatSQLPretty() {#formatsqlpretty}

ネストされたクエリに対してインデントを付けて SQL をフォーマットします。

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

不要な空白を取り除きます。

```typescript standalone
import { minifySQL } from '@kysera/debug'

const sql = `
  SELECT id, name
  FROM users
`
console.log(minifySQL(sql))
// SELECT id, name FROM users
```

### highlightSQL() {#highlightsql}

ターミナル向けに ANSI カラーコードで SQL キーワードをハイライトします。

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## 使用例 {#usage-examples}

### スロークエリ検出 {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### 本番環境でのモニタリング {#production-monitoring}

```typescript
const debugDb = withDebug(db, {
  logQuery: false, // Don't log in production
  slowQueryThreshold: 200,
  maxMetrics: 100,
  onSlowQuery: (sql, duration) => {
    apm.recordTransaction({
      type: 'db.query',
      duration,
      metadata: { sql }
    })

    if (duration > 1000) {
      alerting.critical('Query exceeded 1 second', { sql, duration })
    }
  }
})

// Periodic metrics reporting
setInterval(() => {
  const metrics = debugDb.getMetrics()
  if (metrics.length > 0) {
    const avgDuration = metrics.reduce((sum, m) => sum + m.duration, 0) / metrics.length
    monitoring.gauge('db.query.avg_duration', avgDuration)
    debugDb.clearMetrics()
  }
}, 60000)
```

### カスタムロガー {#custom-logger}

```typescript
import type { KyseraLogger } from '@kysera/core'

const customLogger: KyseraLogger = {
  trace: message => loggingService.trace('db-query', message),
  debug: message => loggingService.debug('db-query', message),
  info: message => loggingService.info('db-query', message),
  warn: message => loggingService.warn('db-query', message),
  error: message => loggingService.error('db-query', message),
  fatal: message => loggingService.fatal('db-query', message)
}

const debugDb = withDebug(db, { logger: customLogger })
```

## パフォーマンスに関する考慮事項 {#performance-considerations}

### メモリ管理 {#memory-management}

デバッグプラグインは、効率的なメトリクス保存のために**循環バッファ（circular buffer）**を使用します。

- デフォルトの上限: 1000件のメトリクス
- 上限に達すると、最も古いメトリクスが自動的に上書きされます
- `maxMetrics` オプションで設定可能です
- **O(1) 挿入** - 配列のシフトや再割り当てが発生しません
- **O(n) 取得** - `getMetrics()` はエントリを時系列順にコピーします（ラップアラウンドを処理）
- 最小限のメモリオーバーヘッド - 固定サイズの配列を使用します
- 配列のリサイズによるガベージコレクションの負荷がありません

### 本番環境での使用 {#production-usage}

<!-- doc-snippet: skip -->
```typescript
// Disable verbose logging
const debugDb = withDebug(db, {
  logQuery: false,
  logParams: false
})

// Use slow query detection only
const debugDb = withDebug(db, {
  logQuery: false,
  slowQueryThreshold: 500,
  onSlowQuery: (sql, duration) => monitoring.recordSlowQuery({ sql, duration })
})

// Smaller buffer for production
const debugDb = withDebug(db, {
  maxMetrics: 100
})
```
