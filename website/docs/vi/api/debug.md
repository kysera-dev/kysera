---
title: "@kysera/debug"
description: "Tài liệu tham khảo API của các tiện ích gỡ lỗi"
slug: "/vi/docs/api/debug"
locale: "vi"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Các tiện ích gỡ lỗi cho Kysera - ghi log truy vấn, phân tích hiệu năng (profiling), định dạng SQL và phân tích hiệu suất.

## Cài đặt {#installation}

```bash
npm install @kysera/debug
```

## Tổng quan {#overview}

**Phụ thuộc (Dependencies):** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Loại gói"}
Đây là một **gói tiện ích** cung cấp các tính năng gỡ lỗi và giám sát. Nó không thuộc mẫu Repository/DAL - nó bọc trực tiếp các thực thể Kysely.
:::

## Tính năng chính {#key-features}

- **Ghi log truy vấn** - Tự động ghi log các truy vấn SQL và thời gian thực thi
- **Chỉ số hiệu năng** - Thu thập và phân tích dữ liệu hiệu năng truy vấn
- **Phát hiện truy vấn chậm** - Xác định và cảnh báo các truy vấn cơ sở dữ liệu chậm
- **Định dạng SQL** - Định dạng và tô sáng SQL để dễ đọc hơn
- **Phân tích hiệu năng truy vấn** - Phân tích hiệu năng chi tiết kèm số liệu thống kê
- **Bộ đệm vòng (Circular Buffer)** - Lưu trữ chỉ số tiết kiệm bộ nhớ

## Bắt đầu nhanh {#quick-start}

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

Bọc một thực thể cơ sở dữ liệu Kysely với các khả năng gỡ lỗi.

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

:::caution{title="Dữ liệu truy vấn"}
`logParams: false` tắt việc ghi log tham số. Bộ đệm chỉ số trong bộ nhớ vẫn bao gồm các giá trị ràng buộc (bound values). Tránh xuất các chỉ số thô ra các log dùng chung. Đặt `logQuery: false` để tắt các log SQL thông thường và cung cấp một callback `onSlowQuery` an toàn nếu SQL của truy vấn chậm cũng cần được bảo vệ.
:::

Khi `logParams: true`, các giá trị bigint được ghi log dưới dạng chuỗi thập phân. Các tham chiếu vòng và các hook `toJSON` ném lỗi sẽ tạo ra `<unserializable>`. Một logger chẩn đoán hoặc callback truy vấn chậm bị ném lỗi hoặc từ chối (reject) sẽ không biến một thao tác cơ sở dữ liệu đã hoàn tất thành một thao tác thất bại.

### Các phương thức DebugDatabase {#debugdatabase-methods}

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

Trình phân tích hiệu năng nâng cao để phân tích hiệu suất chi tiết.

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

Khi đạt đến giới hạn, các truy vấn được ghi nhận cũ nhất sẽ bị ghi đè (được hỗ trợ bởi một [CircularBuffer](#circularbuffer)).

### Các phương thức QueryProfiler {#queryprofiler-methods}

| Phương thức                 | Kiểu trả về       | Mô tả                                           |
| --------------------------- | ----------------- | ----------------------------------------------- |
| `record(metrics)`           | `void`            | Ghi nhận một lần thực thi truy vấn              |
| `getSummary()`              | `ProfilerSummary` | Lấy các số liệu thống kê tổng hợp               |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Lấy các truy vấn chậm hơn ngưỡng (ms)           |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Lấy N truy vấn chậm nhất                        |
| `clear()`                   | `void`            | Xóa tất cả các truy vấn đã ghi nhận             |
| `count` (getter)            | `number`          | Lấy số lượng truy vấn đã ghi nhận               |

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

Bộ đệm vòng kích thước cố định làm nền tảng lưu trữ chỉ số được xuất ra để sử dụng độc lập. Khi đầy, mục cũ nhất sẽ bị ghi đè.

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

### API CircularBuffer {#circularbuffer-api}

| Thành phần         | Kiểu trả về | Mô tả                                                 |
| ------------------ | ----------- | ----------------------------------------------------- |
| `add(item)`        | `void`      | Thêm một mục, ghi đè mục cũ nhất khi đầy - O(1)       |
| `getOrdered()`     | `T[]`       | Bản sao các mục theo thứ tự thời gian - O(n)          |
| `getRaw()`         | `T[]`       | Bản sao các mục theo thứ tự lưu trữ - O(n)            |
| `clear()`          | `void`      | Xóa tất cả các mục                                    |
| `size` (getter)    | `number`    | Số lượng mục hiện tại                                 |
| `capacity` (getter)| `number`    | Số lượng mục tối đa                                   |
| `isFull` (getter)  | `boolean`   | Bộ đệm đã đạt hết dung lượng hay chưa                 |
| `isEmpty` (getter) | `boolean`   | Bộ đệm không có mục nào hay không                     |

Hàm khởi tạo sẽ ném lỗi nếu `maxSize` không phải là một số nguyên dương.

## Các hàm định dạng SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Định dạng SQL với dòng mới trước các từ khóa chính.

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

Định dạng SQL có thụt lề cho các truy vấn lồng nhau.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Loại bỏ các khoảng trắng không cần thiết.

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

Tô sáng các từ khóa SQL bằng mã màu ANSI cho terminal.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Ví dụ sử dụng {#usage-examples}

### Phát hiện truy vấn chậm {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Giám sát trong môi trường Production {#production-monitoring}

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

### Logger tùy chỉnh {#custom-logger}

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

## Lưu ý về hiệu năng {#performance-considerations}

### Quản lý bộ nhớ {#memory-management}

Plugin debug sử dụng **bộ đệm vòng (circular buffer)** để lưu trữ chỉ số hiệu quả:

- Giới hạn mặc định: 1000 chỉ số
- Các chỉ số cũ nhất tự động bị ghi đè khi đạt giới hạn
- Cấu hình thông qua tùy chọn `maxMetrics`
- **Chèn O(1)** - không dịch chuyển mảng hay cấp phát lại bộ nhớ
- **Truy xuất O(n)** - `getMetrics()` sao chép các mục theo thứ tự thời gian (xử lý khi quay vòng)
- Chi phí bộ nhớ tối thiểu - mảng kích thước cố định
- Không gây áp lực cho bộ thu gom rác (garbage collection) do thay đổi kích thước mảng

### Sử dụng trong Production {#production-usage}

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
