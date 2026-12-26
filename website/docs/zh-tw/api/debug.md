---
title: "@kysera/debug"
description: "除錯工具 API 參考"
slug: "/zh-tw/docs/api/debug"
locale: "zh-tw"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Kysera 的除錯工具 — 提供查詢日誌記錄、效能剖析、SQL 格式化與效能分析。

## 安裝 {#installation}

```bash
npm install @kysera/debug
```

## 概覽 {#overview}

**相依套件：** @kysera/core（peer：kysely >=0.29.0）

:::info{title="套件類型"}
這是一個提供除錯與監控功能的**工具套件**。它不屬於 Repository/DAL 模式的一部分，而是直接封裝 Kysely 實例。
:::

## 主要功能 {#key-features}

- **查詢日誌記錄** - 自動記錄 SQL 查詢與執行時間
- **效能指標** - 收集並分析查詢效能資料
- **慢查詢偵測** - 識別並針對緩慢的資料庫查詢發出警示
- **SQL 格式化** - 格式化並凸顯 SQL 語法以提升可讀性
- **查詢效能剖析** - 提供具備統計數據的詳細效能分析
- **環形緩衝區** - 高記憶體效率的指標儲存機制

## 快速開始 {#quick-start}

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

為 Kysely 資料庫實例封裝除錯功能。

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

:::caution{title="查詢資料"}
`logParams: false` 會停用參數日誌記錄，但記憶體中的指標緩衝區仍會包含繫結值。請避免將原始指標匯出至共用日誌。設定 `logQuery: false` 可靜音一般 SQL 日誌；若慢查詢 SQL 同樣需要保護，請提供安全的 `onSlowQuery` 回呼函式。
:::

當 `logParams: true` 時，`bigint` 值會以十進位字串記錄。循環參照與拋出錯誤的 `toJSON` 勾點會產生 `<unserializable>`。診斷日誌記錄器或慢查詢回呼函式若拋出例外或拒絕 Promise，並不會使已完成的資料庫操作變為失敗。

### DebugDatabase 方法 {#debugdatabase-methods}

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

用於詳細效能分析的進階效能剖析器。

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

達到上限時，最舊的查詢紀錄將被覆寫（底層由 [CircularBuffer](#circularbuffer) 支援）。

### QueryProfiler 方法 {#queryprofiler-methods}

| 方法                        | 回傳值            | 說明                               |
| --------------------------- | ----------------- | ---------------------------------- |
| `record(metrics)`           | `void`            | 記錄一次查詢執行                   |
| `getSummary()`              | `ProfilerSummary` | 取得彙總統計數據                   |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | 取得執行時間超過門檻（毫秒）的查詢 |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | 取得最慢的前 N 筆查詢              |
| `clear()`                   | `void`            | 清除所有已記錄的查詢               |
| `count` (getter)            | `number`          | 取得已記錄的查詢數量               |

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

支援指標儲存的固定大小環形緩衝區已匯出供獨立使用。當緩衝區已滿時，最舊的項目會被覆寫。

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

| 成員               | 回傳值    | 說明                                   |
| ------------------ | --------- | -------------------------------------- |
| `add(item)`        | `void`    | 新增項目，已滿時覆寫最舊項目 - O(1)    |
| `getOrdered()`     | `T[]`     | 按時間順序排列的項目複本 - O(n)        |
| `getRaw()`         | `T[]`     | 按儲存順序排列的項目複本 - O(n)        |
| `clear()`          | `void`    | 移除所有項目                           |
| `size` (getter)    | `number`  | 目前的項目數量                         |
| `capacity` (getter)| `number`  | 最大項目容量                           |
| `isFull` (getter)  | `boolean` | 緩衝區是否已達容量上限                 |
| `isEmpty` (getter) | `boolean` | 緩衝區是否沒有任何項目                 |

若 `maxSize` 不是正整數，建構函式將會拋出錯誤。

## SQL 格式化函式 {#sql-formatting-functions}

### formatSQL() {#formatsql}

在主要關鍵字前加上換行以格式化 SQL。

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

為巢狀查詢加上縮排以格式化 SQL。

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

移除不必要的空白字元。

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

使用 ANSI 色彩代碼為終端機凸顯 SQL 關鍵字。

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## 使用範例 {#usage-examples}

### 慢查詢偵測 {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### 正式環境監控 {#production-monitoring}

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

### 自訂日誌記錄器 {#custom-logger}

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

## 效能考量 {#performance-considerations}

### 記憶體管理 {#memory-management}

除錯外掛使用**環形緩衝區**來高效率地儲存指標：

- 預設上限：1000 筆指標
- 達到上限時自動覆寫最舊的指標
- 透過 `maxMetrics` 選項進行設定
- **O(1) 插入** — 無需陣列位移或重新配置記憶體
- **O(n) 讀取** — `getMetrics()` 會將項目複製並依時間順序排列（處理環狀覆寫邊界）
- 極低的記憶體額外負擔 — 固定大小陣列
- 沒有陣列調整大小帶來的垃圾回收壓力

### 正式環境使用 {#production-usage}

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
