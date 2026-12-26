---
title: "@kysera/infra"
description: "인프라 유틸리티 API 레퍼런스"
slug: "/ko/docs/api/infra"
locale: "ko"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Kysera용 인프라 유틸리티 — 헬스 모니터링, 복원력 패턴, 우아한 종료(graceful shutdown)를 제공합니다.

## 설치 {#installation}

```bash
npm install @kysera/infra kysely
```

## 개요 {#overview}

**의존성:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="패키지 유형"}
이 패키지는 인프라 및 복원력 기능을 제공하는 **유틸리티 패키지**입니다. Repository/DAL 패턴의 일부가 아니며 Kysely 인스턴스와 직접 동작합니다.
:::

## 모듈 내보내기 {#module-exports}

모든 기능은 패키지 루트에서 가져올 수 있으며, 필요한 모듈만 선택적으로 가져올 수 있도록 4개의 서브패스(subpath) 내보내기도 제공합니다:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError`는 패키지 루트가 아니라 `@kysera/infra/resilience` 서브패스에서만 **단독으로** 내보내집니다.
:::

## 주요 기능 {#key-features}

- **헬스 모니터링** - 지연 시간 추적을 포함한 데이터베이스 연결 상태 확인
- **재시도 로직** - 지수 백오프(exponential backoff)를 적용한 자동 재시도
- **트랜잭션 재시도** - 직렬화 실패 및 데드락 발생 시 전체 트랜잭션 재실행
- **서킷 브레이커** - 연쇄 장애(cascading failure) 방지
- **우아한 종료** - 데이터베이스 연결의 안전한 종료
- **풀 메트릭** - 커넥션 풀 모니터링 (`pg`, `mysql2`, `better-sqlite3`, tarn; 기타 풀은 `detected: false`로 표시된 정적 플레이스홀더를 반환함)

## 빠른 시작 {#quick-start}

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

## 헬스 모니터링 {#health-monitoring}

### 기본 헬스 체크 {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**헬스 상태 수준:**

- `healthy` - 지연 시간 < 100ms
- `degraded` - 지연 시간 100-500ms
- `unhealthy` - 지연 시간 > 500ms 또는 연결 실패

### 풀 메트릭 포함 {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### 확장 헬스 체크 {#extended-health-check}

`performHealthCheck`는 옵션 객체와 상세(verbose) 모드를 포함하여 `checkDatabaseHealth`를 감쌉니다:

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

### 지속적 모니터링 {#continuous-monitoring}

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

`HealthMonitor`는 `Disposable`을 구현하므로 명시적 리소스 관리(`using`)와 함께 사용할 수 있습니다:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### 데이터베이스 메트릭 {#database-metrics}

`getMetrics`는 `@kysera/debug`의 `withDebug()`로 래핑된 데이터베이스에서 실제 쿼리 통계를 집계합니다:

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
`getMetrics`는 `withDebug`로 래핑된 데이터베이스에서만 **동작하며**, 그렇지 않으면 오류를 발생시킵니다. 데이터베이스 인스턴스가 메트릭을 추적하는지 확인하려면 `hasDatabaseMetrics(db)` 타입 가드를 사용하세요.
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

## 복원력 패턴 {#resilience-patterns}

### 지수 백오프를 적용한 재시도 {#retry-with-exponential-backoff}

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

**인식되는 일시적 오류:**

- 네트워크: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (데드락)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### 재사용 가능한 재시도 래퍼 {#reusable-retry-wrapper}

`createRetryWrapper`는 함수를 한 번 래핑하여 이후 모든 호출이 동일한 옵션으로 재시도되도록 합니다:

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

### 트랜잭션 재시도 (직렬화 실패 및 데드락) {#transaction-retry-serialization-failures--deadlocks}

`SERIALIZABLE`/`REPEATABLE READ` 격리 수준 하에서, 또는 두 트랜잭션이 데드락에 빠질 때마다 데이터베이스는 그중 하나를 중단(abort)시키고 **애플리케이션**이 이를 재실행하기를 기대합니다. `withTransactionRetry`는 시도마다 **새로운 트랜잭션** 내에서 전체 콜백을 재실행하므로, 중단된 시도는 부분 쓰기를 남기지 않으며 재시도는 최신 데이터를 보게 됩니다:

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

**재시도되는 오류 코드** (기본 `shouldRetry: isSerializationError` 기준):

| 방언(Dialect) | 코드 |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | 오류 번호 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (`SQLITE_BUSY_*` 변형 포함) |

래핑된 오류의 `cause` 체인을 최대 5단계까지 추적합니다.
`isSerializationError`는 의도적으로 `isTransientError`보다 **더 좁은 범위**를 가집니다.
커밋 도중 연결이 끊어진 트랜잭션은 이미 커밋되었을 수 있으므로, 이를 재실행하는 것이 자동으로 안전하다고 볼 수 없어 연결 끊김 오류는 제외됩니다.

Kysely 0.29.10은 드라이버 오류를 이미 커밋된 것으로 표시할 수 있습니다.
`withRetry`와 `withTransactionRetry` 모두 래퍼에 재시도 가능한 코드가 포함되어 있거나 사용자 정의 `shouldRetry`가 true를 반환하더라도 추가 시도 없이 해당 오류를 전파합니다.
오류를 래핑할 때는 원본 예외를 `cause`에 유지하세요. 이 가드는 `cause`와 `AggregateError.errors`를 모두 확인합니다.
읽을 수 없거나 순환하는 오류 그래프, 또는 32개 항목을 초과하는 오류 그래프 역시 재시도를 차단합니다. 커밋 결과를 알 수 없는 경우 또 다른 쓰기를 제출하기 전에 결과를 조정(reconcile)하세요.

기본값은 충돌 상황에 맞게 `withRetry`와 다릅니다:
`delayMs: 100`, `maxDelayMs: 2000` (지수 백오프 + 지터는 동일하게 적용), `maxAttempts: 3`.

콜백 작성 시 지켜야 할 두 가지 규칙:

1. **재실행해도 안전해야 합니다.** 외부 부수 효과(큐 발행, HTTP 호출)는 콜백 바깥에 두거나 멱등(idempotent)하게 만드세요.
2. **필요한 경우 콜백 내부에서 격리 수준을 설정하세요.** — 첫 번째 문장으로 `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (또는 `REPEATABLE READ`)을 실행하세요. 각 재시도는 완전히 새로운 트랜잭션이므로 재시도할 때마다 격리 수준이 다시 적용됩니다.

`Kysely<DB>`와 `KyseraExecutor<DB>` 모두에서 동작합니다 — `db.transaction().execute(fn)`만 호출하므로 플러그인으로 래핑된 실행기(executor)도 매 시도마다 플러그인을 활성 상태로 유지합니다.

### 서킷 브레이커 {#circuit-breaker}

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

**서킷 상태:**

- `closed` - 정상 작동
- `open` - 실패가 너무 많아 요청이 즉시 실패함
- `half-open` - 복구 테스트 중이며 하나의 요청만 허용함

**동시성 규약(Concurrency Contract):**
- `execute()`, `reset()`, `forceOpen()`은 내부 뮤텍스(mutex)를 통해 상태 전이를 직렬화하므로 비동기(async) 메서드입니다.
- `getState()`, `isOpen()`, `isClosed()`는 동기식 스냅샷 읽기입니다(JavaScript는 싱글 스레드이므로 읽기가 원자적이며 뮤텍스가 필요하지 않습니다).
- 여러 동시 요청에서도 안전하게 사용할 수 있습니다.

**CircuitBreakerError:**

`execute()`는 서킷이 열려 있거나(`'Circuit breaker is open'`), half-open 테스트 요청이 이미 진행 중일 때(`'Circuit breaker is testing recovery'`) `CircuitBreakerError`를 reject합니다. 이 오류는 `@kysera/core`의 `DatabaseError`를 확장하며 `@kysera/infra/resilience` 서브패스에서만 내보내집니다.

### 결합된 복원력 {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## 커넥션 풀 메트릭 {#connection-pool-metrics}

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

풀 유형은 생성 시 한 번 감지됩니다. 인식되는 풀은 `pg` (PostgreSQL), `mysql2`, `better-sqlite3`, 그리고 **tarn.js**(kysely의 `MssqlDialect`와 knex가 사용하는 풀 — 공개 `numUsed()`/`numFree()`/`numPendingAcquires()` 카운터를 통해 감지되며, tarn은 `end()` 대신 `destroy()`를 가지므로 전달할 때 `DatabasePool`로 캐스팅해야 합니다)입니다.

모든 결과에는 `detected` 플래그가 포함되어 대시보드가 실제 데이터와 스텁(stub)을 구분할 수 있습니다:

- 인식된 풀 → `detected: true`와 함께 실제 카운터 반환
- 그 외 풀 유형 → 정적 플레이스홀더 `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` 반환 — 실제 사용량이 아니라 "알 수 없음"으로 취급하세요.

MSSQL 참고 사항: kysely의 `MssqlDialect`는 tarn 풀을 내부적으로 생성하고 노출하지 않으므로, 일반적인 kysely MSSQL 설정에서는 `createMetricsPool`에 전달할 풀 객체가 없습니다. tarn 메트릭은 tarn 풀을 직접 생성하거나 별도로 보유한 경우에만 얻을 수 있습니다.

## 우아한 종료 {#graceful-shutdown}

### 자동 시그널 핸들러 {#automatic-signal-handlers}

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

### 수동 종료 {#manual-shutdown}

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

### 종료 컨트롤러 {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### 드레인 시맨틱스 {#drain-semantics}

`gracefulShutdown`이 실제로 수행하는 작업은 `onShutdown` 훅을 실행한 뒤 `db.destroy()`를 호출하고, 이 전체 과정을 `timeout`과 레이스(race)하는 것입니다. 따라서 드레인(drain) 동작은 Kysera가 아니라 **드라이버의** `destroy` 구현에서 비롯됩니다:

- **진행 중인 쿼리: 강제 종료되지 않고 드레인됩니다.** `pg` 드라이버에서 `destroy()`는 `pool.end()`이며, 체크아웃된 연결이 반환될 때까지 기다립니다 — 이미 실행 중인 쿼리는 정상적으로 완료되고 종료는 해당 쿼리가 끝난 후 resolve됩니다(실제 PostgreSQL 대상 통합 테스트로 검증됨). `mysql2`의 `pool.end()`도 동일하게 동작합니다.
- **새 작업: 차단(gate)되지 않습니다.** 종료가 진행되는 동안 다른 코드가 쿼리를 발행하는 것을 막지는 않으며, 타이밍을 놓친 쿼리는 `"driver has already been destroyed"` 오류로 실패합니다. 컨트롤러의 `isShuttingDown()`은 게이트가 아니라 확인할 수 있는 플래그입니다.
- **타임아웃 시: 취소되지 않고 reject됩니다.** 드레인이 `timeout`보다 오래 걸리면 `gracefulShutdown`은 reject되지만, `db.destroy()`는 백그라운드에서 계속 실행됩니다(Promise race로는 이를 취소할 수 없습니다).

깔끔한 드레인을 위한 패턴은 **새 요청 유입 중단 → 진행 중인 작업 대기 → 풀 종료** 순서입니다:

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

## API 레퍼런스 {#api-reference}

### 헬스 타입 {#health-types}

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

`GetMetricsOptions`, `MetricsResult` 및 `hasDatabaseMetrics` 타입 가드는 [데이터베이스 메트릭](#database-metrics)을 참조하세요.

### 복원력 타입 {#resilience-types}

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

### CircuitBreaker 클래스 {#circuitbreaker-class}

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

### 풀 타입 {#pool-types}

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

### 종료 타입 {#shutdown-types}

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

## 모범 사례 {#best-practices}

1. **프로덕션 환경에서는 항상 헬스 모니터링을 사용하세요**
2. **최대의 복원력을 위해 재시도와 서킷 브레이커를 함께 사용하세요**
3. **SLA에 맞는 적절한 타임아웃을 설정하세요**
4. **연결 고갈을 방지하기 위해 풀 메트릭을 모니터링하세요**
5. **리소스 누수를 막기 위해 종료 핸들러를 초기에 등록하세요**
