---
title: "@kysera/debug"
description: "디버그 유틸리티 API 레퍼런스"
slug: "/ko/docs/api/debug"
locale: "ko"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

쿼리 로깅, 프로파일링, SQL 포맷팅 및 성능 분석을 위한 Kysera 디버그 유틸리티입니다.

## 설치 {#installation}

```bash
npm install @kysera/debug
```

## 개요 {#overview}

**의존성:** @kysera/core (피어 의존성: kysely >=0.29.0)

:::info{title="패키지 유형"}
이 패키지는 디버깅 및 모니터링 기능을 제공하는 **유틸리티 패키지**입니다. Repository/DAL 패턴의 일부가 아니며, Kysely 인스턴스를 직접 래핑합니다.
:::

## 주요 기능 {#key-features}

- **쿼리 로깅** - SQL 쿼리 및 실행 시간 자동 로깅
- **성능 메트릭** - 쿼리 성능 데이터 수집 및 분석
- **느린 쿼리 감지** - 느린 데이터베이스 쿼리 식별 및 알림
- **SQL 포맷팅** - 가독성을 높이기 위한 SQL 포맷팅 및 구문 강조
- **쿼리 프로파일링** - 통계를 포함한 상세 성능 분석
- **원형 버퍼(Circular Buffer)** - 메모리 효율적인 메트릭 저장

## 빠른 시작 {#quick-start}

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

Kysely 데이터베이스 인스턴스를 디버그 기능으로 래핑합니다.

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

:::caution{title="쿼리 데이터"}
`logParams: false`는 파라미터 로깅을 억제합니다. 인메모리 메트릭 버퍼에는 여전히 바인딩된 값이 포함됩니다. 원시 메트릭을 공유 로그로 내보내지 마세요. 일반 SQL 로그를 끄려면 `logQuery: false`를 설정하고, 느린 쿼리 SQL도 보호해야 한다면 안전한 `onSlowQuery` 콜백을 제공하세요.
:::

`logParams: true`를 설정하면 bigint 값은 10진수 문자열로 로깅됩니다. 순환 참조나 예외를 던지는 `toJSON` 훅은 `<unserializable>`을 출력합니다. 진단 로거 또는 느린 쿼리 콜백이 예외를 던지거나 거부(reject)되더라도 완료된 데이터베이스 작업이 실패로 처리되지는 않습니다.

### DebugDatabase 메서드 {#debugdatabase-methods}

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

상세 성능 분석을 위한 고급 프로파일러입니다.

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

제한에 도달하면 가장 오래전에 기록된 쿼리가 덮어쓰기됩니다([CircularBuffer](#circularbuffer) 기반).

### QueryProfiler 메서드 {#queryprofiler-methods}

| 메서드                      | 반환 타입         | 설명                                   |
| --------------------------- | ----------------- | -------------------------------------- |
| `record(metrics)`           | `void`            | 쿼리 실행 기록                         |
| `getSummary()`              | `ProfilerSummary` | 집계된 통계 조회                       |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | 임계값(ms)보다 느린 쿼리 조회          |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | 가장 느린 상위 N개 쿼리 조회           |
| `clear()`                   | `void`            | 기록된 모든 쿼리 초기화                |
| `count` (getter)            | `number`          | 기록된 쿼리 수 조회                    |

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

메트릭 저장소의 기반이 되는 고정 크기 링 버퍼가 단독 사용을 위해 내보내집니다. 버퍼가 가득 차면 가장 오래된 항목이 덮어쓰기됩니다.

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

| 멤버               | 반환 타입 | 설명                                                    |
| ------------------ | --------- | ------------------------------------------------------- |
| `add(item)`        | `void`    | 항목 추가, 가득 찬 경우 가장 오래된 항목 덮어쓰기 - O(1) |
| `getOrdered()`     | `T[]`     | 시간순으로 정렬된 항목 복사본 - O(n)                    |
| `getRaw()`         | `T[]`     | 저장 순서대로 된 항목 복사본 - O(n)                     |
| `clear()`          | `void`    | 모든 항목 제거                                          |
| `size` (getter)    | `number`  | 현재 항목 수                                            |
| `capacity` (getter)| `number`  | 최대 항목 수                                            |
| `isFull` (getter)  | `boolean` | 버퍼가 최대 용량에 도달했는지 여부                      |
| `isEmpty` (getter) | `boolean` | 버퍼가 비어 있는지 여부                                 |

`maxSize`가 양의 정수가 아니면 생성자가 예외를 발생(throw)시킵니다.

## SQL 포맷팅 함수 {#sql-formatting-functions}

### formatSQL() {#formatsql}

주요 키워드 앞에 줄바꿈을 추가하여 SQL을 포맷합니다.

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

중첩 쿼리에 들여쓰기를 적용하여 SQL을 포맷합니다.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

불필요한 공백을 제거합니다.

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

터미널용 ANSI 색상 코드로 SQL 키워드를 강조 표시합니다.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## 사용 예제 {#usage-examples}

### 느린 쿼리 감지 {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### 프로덕션 모니터링 {#production-monitoring}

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

### 커스텀 로거 {#custom-logger}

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

## 성능 고려 사항 {#performance-considerations}

### 메모리 관리 {#memory-management}

디버그 플러그인은 효율적인 메트릭 저장을 위해 **원형 버퍼(circular buffer)**를 사용합니다:

- 기본 제한: 1000개 메트릭
- 제한에 도달하면 가장 오래된 메트릭이 자동으로 덮어쓰기됨
- `maxMetrics` 옵션을 통해 구성 가능
- **O(1) 삽입** - 배열 시프팅이나 재할당 없음
- **O(n) 조회** - `getMetrics()`는 순환 래핑(wrap-around)을 처리하여 시간순으로 항목을 복사
- 최소한의 메모리 오버헤드 - 고정 크기 배열
- 배열 크기 조정으로 인한 가비지 컬렉션 부담 없음

### 프로덕션 사용 {#production-usage}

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
