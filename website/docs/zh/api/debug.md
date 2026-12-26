---
title: "@kysera/debug"
description: "调试工具 API 参考"
slug: "/zh/docs/api/debug"
locale: "zh"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Kysera 的调试工具——提供查询日志记录、性能分析、SQL 格式化和性能评估功能。

## 安装 {#installation}

```bash
npm install @kysera/debug
```

## 概述 {#overview}

**依赖项：** `@kysera/core`（peer 依赖：`kysely >=0.29.0`）

:::info{title="包类型"}
这是一个提供调试和监控功能的**工具包**。它不属于 Repository/DAL 模式的一部分——它直接包装 Kysely 实例。
:::

## 核心特性 {#key-features}

- **查询日志记录** - 自动记录 SQL 查询及其执行耗时
- **性能指标** - 收集并分析查询性能数据
- **慢查询检测** - 识别慢速数据库查询并触发告警
- **SQL 格式化** - 格式化并高亮显示 SQL 以提高可读性
- **查询性能分析** - 提供带有统计数据的详细性能分析
- **环形缓冲区** - 内存高效的指标存储

## 快速开始 {#quick-start}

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

为 Kysely 数据库实例包装调试功能。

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

:::caution{title="查询数据"}
`logParams: false` 会禁止记录查询参数，但内存中的指标缓冲区仍会包含绑定的参数值。请避免将原始指标直接导出到共享日志中。如需静默普通 SQL 日志，请设置 `logQuery: false`；如果慢查询 SQL 也需要敏感数据保护，请提供安全的 `onSlowQuery` 回调。
:::

当 `logParams: true` 时，`bigint` 值会以十进制字符串形式记录。循环引用以及会抛出异常的 `toJSON` 钩子会输出 `<unserializable>`。即使诊断日志器或慢查询回调抛出异常或返回 rejected Promise，也不会导致已完成的数据库操作变为失败。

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

用于详细性能分析的高级分析器。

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

达到上限时，最早记录的查询将被覆盖（底层由 [CircularBuffer](#circularbuffer) 实现）。

### QueryProfiler 方法 {#queryprofiler-methods}

| 方法                        | 返回值            | 说明                               |
| --------------------------- | ----------------- | ---------------------------------- |
| `record(metrics)`           | `void`            | 记录一次查询执行                   |
| `getSummary()`              | `ProfilerSummary` | 获取聚合统计信息                   |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | 获取耗时超过阈值（ms）的查询       |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | 获取耗时最长的 N 条查询            |
| `clear()`                   | `void`            | 清空所有已记录的查询               |
| `count` (getter)            | `number`          | 获取已记录的查询数量               |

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

用于指标存储的固定大小环形缓冲区也已导出，可供独立使用。缓冲区满时，最早的条目将被覆盖。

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

| 成员               | 返回值    | 说明                                           |
| ------------------ | --------- | ---------------------------------------------- |
| `add(item)`        | `void`    | 添加条目，满时覆盖最早条目 - O(1)              |
| `getOrdered()`     | `T[]`     | 按时间顺序返回条目的副本 - O(n)                |
| `getRaw()`         | `T[]`     | 按底层存储顺序返回条目的副本 - O(n)            |
| `clear()`          | `void`    | 移除所有条目                                   |
| `size` (getter)    | `number`  | 当前条目数                                     |
| `capacity` (getter)| `number`  | 最大条目数                                     |
| `isFull` (getter)  | `boolean` | 缓冲区是否已满                                 |
| `isEmpty` (getter) | `boolean` | 缓冲区是否为空                                 |

如果 `maxSize` 不是正整数，构造函数会抛出异常。

## SQL 格式化函数 {#sql-formatting-functions}

### formatSQL() {#formatsql}

在主要关键字前换行以格式化 SQL。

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

为嵌套查询添加缩进以格式化 SQL。

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

移除不必要的空白字符。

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

使用 ANSI 颜色代码在终端中高亮 SQL 关键字。

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## 使用示例 {#usage-examples}

### 慢查询检测 {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### 生产环境监控 {#production-monitoring}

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

### 自定义日志器 {#custom-logger}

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

## 性能考量 {#performance-considerations}

### 内存管理 {#memory-management}

调试插件使用**环形缓冲区**来高效存储指标：

- 默认上限：1000 条指标
- 达到上限时自动覆盖最早的指标
- 可通过 `maxMetrics` 选项进行配置
- **O(1) 插入** - 无需数组移位或重新分配内存
- **O(n) 读取** - `getMetrics()` 会按时间顺序复制条目（自动处理回绕）
- 极低的内存开销 - 固定大小数组
- 无数组扩容导致的垃圾回收压力

### 生产环境使用 {#production-usage}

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
