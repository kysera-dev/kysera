---
title: "프로덕션 운영"
description: "@kysera/infra를 사용한 헬스 체크, 풀 메트릭, 재시도, 서킷 브레이커 및 그레이스풀 셧다운"
slug: "/ko/docs/guides/production"
locale: "ko"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# 프로덕션 운영 {#production-operations}

`@kysera/infra`는 데이터베이스 기반 서비스가 프로덕션 환경에서 필요로 하는 운영용 구성 요소인 헬스 체크, 커넥션 풀 메트릭, 백오프 재시도, 서킷 브레이커, 그레이스풀 셧다운(graceful shutdown)을 패키지로 제공합니다. 서드파티 런타임 의존성이 없으며 모든 Kysely 다이얼렉트에서 동작합니다.

```bash
pnpm add @kysera/infra
```

모든 기능은 패키지 루트에서 가져올 수 있으며, 더 세분화된 임포트를 위해 각 모듈을 서브패스(subpath)로도 노출합니다.

| 서브패스                   | 포함 내용                                                      |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError`는 패키지 루트가 아닌 `@kysera/infra/resilience` 서브패스에서만 내보냅니다(**only**). `instanceof` 검사가 필요할 때는 해당 서브패스에서 임포트하세요.

:::

## 헬스 체크 {#health-checks}

`checkDatabaseHealth`는 가벼운 핑 쿼리(`SELECT 1`, 5초 타임아웃 적용)를 실행하고 지연 시간에 따라 결과를 분류합니다. 100&nbsp;ms 미만은 `healthy`, 500&nbsp;ms 미만은 `degraded`, 그보다 느리거나 오류가 발생하면 `unhealthy`로 분류합니다.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

결과 객체의 형태는 다음과 같습니다.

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

`performHealthCheck`는 옵션 객체(`HealthCheckOptions`)를 받는 확장 버전입니다. 커넥션 메트릭을 위한 `pool`, 추가 진단 정보를 포함하는 `verbose`(`databaseVersion` 필드는 현재 플레이스홀더입니다), 그리고 커스텀 `logger`를 전달할 수 있습니다.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## 풀 메트릭 {#pool-metrics}

`createMetricsPool`은 드라이버 커넥션 풀을 변경하지 않고 감싸며 `{ total, active, idle, waiting }`을 반환하는 `getMetrics()` 메서드를 추가합니다. 래핑된 풀을 헬스 체크 함수에 전달하면 결과에 `poolMetrics`가 포함됩니다.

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

드라이버 감지는 생성 시점에 한 번만 수행됩니다.

- **`pg`** (PostgreSQL) — `totalCount` / `idleCount` / `waitingCount`에서 가져온 실제 메트릭
- **`mysql2`** — 내부 커넥션 목록에서 가져온 실제 메트릭; `waiting`은 항상 `0`입니다(`mysql2`가 노출하지 않음)
- **`better-sqlite3`** — SQLite에는 풀링이 없으므로 정적 단일 커넥션(`total: 1`)을 보고합니다
- **tarn.js** (Kysely의 `MssqlDialect`와 knex 뒤에서 동작하는 풀) — 풀 객체를 직접 보유하고 있다면 `numUsed()` / `numFree()` / `numPendingAcquires()`에서 가져온 실제 메트릭을 제공합니다(Kysely의 `MssqlDialect`는 내부적으로 tarn 풀을 생성하며 외부에 노출하지 않습니다)
- **그 외** — 정적 플레이스홀더 값(`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

모든 결과에는 `detected: boolean`이 포함됩니다. 인식된 풀에서 수치를 가져왔을 때는 `true`, 플레이스홀더 값일 때는 `false`입니다. 경보(alert)는 실제 포화 상태에 대해서만 설정하고, `detected: false` 수치에 대해서는 설정하지 마세요.

## 지속적 모니터링 {#continuous-monitoring}

`HealthMonitor`는 주기적으로 `checkDatabaseHealth`를 실행하고 각 결과를 콜백으로 전달합니다. 이전 체크가 다음 간격을 넘겨서 계속 실행 중인 경우, 겹치는 체크는 쌓이지 않고 건너뜁니다.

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

`HealthMonitor`는 `Disposable`을 구현하므로, 명시적 리소스 관리(TypeScript 5.2+)를 사용하면 스코프를 벗어날 때 자동으로 중지됩니다.

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## 백오프 재시도 {#retry-with-backoff}

`withRetry`는 일시적 실패 시 지수 백오프(exponential backoff)와 지터(jitter)를 적용해 함수를 다시 실행합니다.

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

`RetryOptions`와 기본값은 다음과 같습니다.

| 옵션           | 기본값             | 의미                                                   |
| -------------- | ------------------ | ------------------------------------------------------ |
| `maxAttempts`  | `3`                | 총 시도 횟수(최소 1 이상이어야 함)                     |
| `delayMs`      | `1000`             | 시도 간 초기 지연 시간                                 |
| `maxDelayMs`   | `30000`            | 지수 백오프 상한선(`delayMs` 이상이어야 함)            |
| `backoff`      | `true`             | 지수 백오프 사용 여부(`delayMs * 2^attempt`)           |
| `jitterFactor` | `0.25`             | 쏠림 현상(thundering herd) 방지를 위해 각 지연을 ±25% 무작위화 |
| `shouldRetry`  | `isTransientError` | 오류의 재시도 가능 여부를 판단하는 조건 함수           |
| `onRetry`      | —                  | 각 재시도 직전에 호출되는 `(attempt, error)` 콜백      |

기본 조건 함수인 `isTransientError`는 오류의 `code`(MSSQL의 경우 `number` 포함)를 알려진 일시적 오류 계열과 대조합니다.

- **네트워크**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: 연결 실패 계열(`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), 직렬화 실패 `40001`, 데드락 `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: 타임아웃(`-2`), 데드락(`1205`), 잠금 타임아웃(`1222`), 연결 오류(`-1`, `233`, `10054`, `10053`)

호출 지점마다 감싸는 대신 재사용 가능한 재시도 함수를 만들려면 `createRetryWrapper`를 사용하세요.

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### 전체 트랜잭션 재시도 {#retrying-whole-transactions}

`withRetry`는 *함수* 하나를 다시 실행하므로, 직렬화 경합에서 패배한 트랜잭션에는 적합하지 않습니다. 실패한 트랜잭션은 롤백되며, 재시도는 최신 데이터를 다시 읽는 **새로운 트랜잭션**이어야 합니다. 이럴 때는 `withTransactionRetry`를 사용하세요.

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

이 함수는 "다시 실행 가능"함이 명확한 오류(`isSerializationError`)에 대해서만 재시도합니다: PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205(데드락 희생자), SQLite `SQLITE_BUSY*`. 연결 오류는 의도적으로 재시도하지 **않습니다**. 커밋 도중 끊긴 트랜잭션이 실제로는 커밋되었을 수 있어 무작정 다시 실행하면 작업이 중복 적용될 위험이 있기 때문입니다. 또한 매 시도마다 콜백이 처음부터 다시 실행되므로 이메일 발송, 큐 발행 등 외부 부수 효과는 콜백 밖에 두어야 합니다.

## 서킷 브레이커 {#circuit-breaker}

`CircuitBreaker`는 실패 임계치에 도달하면 이미 장애가 난 데이터베이스를 계속 두드리는 대신 빠르게 실패(fail fast)하도록 합니다. 상태는 `closed`(정상), `open`(즉시 거부), `half-open`(`resetTimeMs` 경과 후 탐색 요청 1건을 허용하며, 성공 시 회로를 닫고 실패 시 다시 엶)으로 구성됩니다. `closed` 상태에서 요청이 성공하면 연속 실패 카운터가 초기화됩니다.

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

상태 조회는 동기적으로 동작하며, 상태 변경은 비동기적으로 동작합니다(뮤텍스로 보호됨).

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

재시도와 서킷 브레이커는 자연스럽게 조합됩니다. 재시도를 브레이커 *내부*에 두면 재시도 전체가 하나의 보호된 호출로 계산됩니다.

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## 그레이스풀 셧다운 {#graceful-shutdown}

`gracefulShutdown`은 선택적 `onShutdown` 훅을 실행한 뒤 `db.destroy()`를 호출하며, 이를 타임아웃(기본 30초; 초과 시 타임아웃 오류로 거부됨)과 경쟁(race)시킵니다. `registerShutdownHandlers`는 이를 프로세스 시그널에 연결합니다.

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

시그널을 받으면 데이터베이스를 닫고 종료 코드 0(실패 시 1)으로 프로세스를 종료합니다. 종료 중에 들어온 중복 시그널은 무시합니다. 프로세스 시그널을 지원하지 않는 런타임에서는 경고를 로깅하고 아무것도 등록하지 않으므로, 이러한 환경에서 수동으로 제어하려면 `createShutdownController`를 사용하세요.

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)`는 대칭적인 API 구성을 위한 단순 `db.destroy()` 래퍼입니다.

### 실제로 드레인되는 항목과 그렇지 않은 항목 {#what-actually-drains-and-what-doesnt}

`gracefulShutdown`은 `db.destroy()` 주변에 타임아웃과 훅을 추가할 뿐이며, 실제 드레인(drain) 동작 자체는 드라이버의 동작을 따릅니다.

- **실행 중인 쿼리는 완료됩니다.** `pg` 드라이버의 `destroy()`는 `pool.end()`로, 체크아웃된 커넥션을 강제 종료하지 않고 완료될 때까지 기다립니다(실제 PostgreSQL 통합 테스트로 검증됨). `mysql2`도 동일하게 동작합니다.
- **새 쿼리는 차단되지 않습니다.** destroy가 시작된 이후에 발행된 모든 쿼리는 "driver has already been destroyed" 오류로 실패합니다. 셧다운은 요청 게이트가 아닙니다.
- **`timeout`은 작업을 취소하는 것이 아니라 Promise를 거부합니다.** 타임아웃으로 거부된 이후에도 기저의 `destroy()`는 백그라운드에서 계속 진행됩니다.

따라서 드레인 순서는 직접 관리해야 합니다. 먼저 **신규 유입을 중단**하고(HTTP 서버 닫기, 작업 큐 소비 중지), **진행 중인 작업을 대기**한 뒤에 `gracefulShutdown`을 호출하세요. `onShutdown` 훅이 바로 이 용도로 제공됩니다.

## 쿼리 메트릭 {#query-metrics}

`@kysera/infra/health`의 `getMetrics`는 실제 쿼리 통계를 집계하지만, 쿼리별 실행 시간을 수집하는 [`@kysera/debug`](/ko/docs/api/debug)의 `withDebug`로 감싼 데이터베이스 인스턴스에서만 동작합니다.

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

인스턴스가 `withDebug`로 감싸져 있지 않으면 집계할 데이터가 없으므로 `getMetrics`가 **예외를 던집니다**. 스테이징 환경에서만 활성화하는 등 조건부로 래핑하는 경우에는 `hasDatabaseMetrics(db)`로 먼저 확인하세요.

:::

## 전체 구성 예시 {#putting-it-together}

각 구성 요소를 조합한 최소한의 프로덕션 부트스트랩 예시는 다음과 같습니다.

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

`result.status`에 따라 200 또는 503을 반환하는 엔드포인트(`/healthz`)에 헬스 체크를 노출하면, 오케스트레이터용 liveness 체크, 용량 산정을 위한 메트릭, 일시적 장애에 대한 복원력, 배포 시 깔끔한 커넥션 정리까지 전체 운영 루프를 갖출 수 있습니다.

## 관련 문서 {#related}

- [모범 사례](/ko/docs/guides/best-practices) — 일반적인 프로덕션 패턴
- [@kysera/infra API 레퍼런스](/ko/docs/api/infra)
- [@kysera/debug API 레퍼런스](/ko/docs/api/debug) — 쿼리 로깅 및 프로파일링
- [문제 해결](/ko/docs/guides/troubleshooting)
