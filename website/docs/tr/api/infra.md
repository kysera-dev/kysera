---
title: "@kysera/infra"
description: "Altyapı yardımcı araçları API referansı"
slug: "/tr/docs/api/infra"
locale: "tr"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Kysera için altyapı yardımcı araçları — sağlık izleme, dayanıklılık örüntüleri ve zarif kapanış.

## Kurulum {#installation}

```bash
npm install @kysera/infra kysely
```

## Genel Bakış {#overview}

**Bağımlılıklar:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Paket Türü"}
Bu paket, altyapı ve dayanıklılık özellikleri sağlayan bir **yardımcı araç paketidir**. Repository/DAL örüntüsünün bir parçası değildir — doğrudan Kysely örnekleriyle çalışır.
:::

## Modül Dışa Aktarımları {#module-exports}

Her şey paket kökünden ve ayrıca hedefli içe aktarımlar için dört alt yol (subpath) dışa aktarımından kullanılabilir:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` **yalnızca** `@kysera/infra/resilience` alt yolundan dışa aktarılır, paket kökünden dışa aktarılmaz.
:::

## Temel Özellikler {#key-features}

- **Sağlık İzleme** - Gecikme takibi ile veritabanı bağlantı kontrolleri
- **Yeniden Deneme Mantığı** - Üstel geri çekilme (exponential backoff) ile otomatik yeniden denemeler
- **İşlem Yeniden Denemesi** - Serileştirme hatalarında ve kilitlenmelerde (deadlock) tüm işlemi yeniden çalıştırma
- **Devre Kesici** - Zincirleme hataları önleme
- **Zarif Kapanış** - Veritabanı bağlantılarının temiz şekilde sonlandırılması
- **Havuz Metrikleri** - Bağlantı havuzu izleme (`pg`, `mysql2`, `better-sqlite3`, tarn; diğer havuzlar `detected: false` olarak işaretlenmiş statik yer tutucular bildirir)

## Hızlı Başlangıç {#quick-start}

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

## Sağlık İzleme {#health-monitoring}

### Temel Sağlık Kontrolü {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Sağlık Durumu Seviyeleri:**

- `healthy` - Gecikme < 100ms
- `degraded` - Gecikme 100-500ms
- `unhealthy` - Gecikme > 500ms veya bağlantı başarısız

### Havuz Metrikleri ile {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Genişletilmiş Sağlık Kontrolü {#extended-health-check}

`performHealthCheck`, `checkDatabaseHealth` işlevini bir seçenek nesnesi ve ayrıntılı (verbose) mod ile sarmalar:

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

### Sürekli İzleme {#continuous-monitoring}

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

`HealthMonitor`, `Disposable` arayüzünü uygular; dolayısıyla açık kaynak yönetimi (`using`) ile çalışır:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Veritabanı Metrikleri {#database-metrics}

`getMetrics`, `@kysera/debug` içindeki `withDebug()` ile sarmalanmış bir veritabanından gerçek sorgu istatistiklerini toplar:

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
`getMetrics` **yalnızca** `withDebug` ile sarmalanmış bir veritabanında çalışır — aksi durumda hata fırlatır. Bir veritabanı örneğinin metrik izleyip izlemediğini kontrol etmek için `hasDatabaseMetrics(db)` tür korumasını kullanın.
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

## Dayanıklılık Örüntüleri {#resilience-patterns}

### Üstel Geri Çekilme ile Yeniden Deneme {#retry-with-exponential-backoff}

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

**Tanınan Geçici Hatalar:**

- Ağ: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Yeniden Kullanılabilir Yeniden Deneme Sarmalayıcısı {#reusable-retry-wrapper}

`createRetryWrapper` bir fonksiyonu bir kez sarmalar, böylece her çağrı aynı seçeneklerle yeniden denenir:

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

### İşlem Yeniden Denemesi (Serileştirme Hataları ve Kilitlenmeler) {#transaction-retry-serialization-failures--deadlocks}

`SERIALIZABLE`/`REPEATABLE READ` izolasyonu altında — veya iki işlem
birbirini kilitlediğinde (deadlock) — veritabanı işlemlerden birini iptal eder ve
**uygulamanın** işlemi yeniden çalıştırmasını bekler. `withTransactionRetry` tüm
geri çağırmayı her denemede **yeni bir işlem** içinde yeniden çalıştırır; böylece
iptal edilen denemeler kısmi yazma bırakmaz ve yeniden denemeler güncel verileri görür:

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

**Yeniden denenen hata kodları** (varsayılan `shouldRetry: isSerializationError` aracılığıyla):

| Lehçe | Kodlar |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | hata numarası 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (`SQLITE_BUSY_*` varyantları dahil) |

Sarmalanmış hataların `cause` zinciri izlenir (en fazla 5 seviye).
`isSerializationError` kasıtlı olarak `isTransientError` işlevinden **daha dardır**:
bağlantı kopmaları hariç tutulur çünkü commit ortasında kesilen bir işlem
halihazırda commit edilmiş olabilir — yeniden çalıştırmak otomatik olarak güvenli değildir.

Kysely 0.29.10 bir sürücü hatasını halihazırda commit edilmiş olarak işaretleyebilir. Hem
`withRetry` hem de `withTransactionRetry`, bir sarmalayıcı yeniden denenebilir bir kod
taşıdığında veya özel bir `shouldRetry` true döndürdüğünde bile bu hatayı başka bir
deneme yapmadan iletir. Hataları sarmalarken özgün istisnayı `cause` içinde tutun.
Koruma hem `cause` hem de `AggregateError.errors` alanlarını kontrol eder.
Okunamayan, döngüsel veya 32 girdiyi aşan bir hata grafiği de yeniden denemeleri engeller.
Commit sonucu bilinmiyorsa, başka bir yazma göndermeden önce sonucu uzlaştırın.

Çatışmalar için önem taşıyan noktalarda varsayılanlar `withRetry` ile farklılık gösterir:
`delayMs: 100`, `maxDelayMs: 2000` (yine üstel geri çekilme + jitter),
`maxAttempts: 3`.

Geri çağırma için iki kural:

1. **Yeniden çalıştırılması güvenli olmalıdır.** Dış yan etkileri (kuyruğa
   yayınlama, HTTP çağrıları) geri çağırmanın dışında tutun veya idempotent hale getirin.
2. **Gerekiyorsa izolasyonu geri çağırma içinde ayarlayın** — ilk ifade olarak
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (veya `REPEATABLE READ`) çalıştırın;
   her deneme yepyeni bir işlem olduğu için her yeniden deneme bunu yeniden uygular.

Hem `Kysely<DB>` hem de `KyseraExecutor<DB>` ile çalışır — yalnızca
`db.transaction().execute(fn)` çağrısı yapar, bu nedenle eklentiyle sarmalanmış bir
yürütücü her denemenin içinde eklentilerini etkin tutar.

### Devre Kesici {#circuit-breaker}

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

**Devre Durumları:**

- `closed` - Normal çalışma
- `open` - Çok fazla hata, istekler hemen başarısız olur
- `half-open` - Kurtarma test ediliyor, bir isteğe izin verir

**Eşzamanlılık Sözleşmesi:**
- `execute()`, `reset()` ve `forceOpen()` durum geçişlerini dahili bir mutex üzerinden sıraya koyar — bu yüzden asenkrondurlar
- `getState()`, `isOpen()` ve `isClosed()` senkron anlık görüntü okumalarıdır (JavaScript tek iş parçacıklıdır, bu yüzden okumalar atomiktir ve mutex gerektirmez)
- Birden fazla eşzamanlı istek arasında kullanımı güvenlidir

**CircuitBreakerError:**

`execute()`, devre açıkken (`'Circuit breaker is open'`) veya half-open test isteği halihazırda yürütülürken (`'Circuit breaker is testing recovery'`) `CircuitBreakerError` ile reddeder. `@kysera/core` içindeki `DatabaseError` sınıfından türer ve yalnızca `@kysera/infra/resilience` alt yolundan dışa aktarılır.

### Birleşik Dayanıklılık {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Bağlantı Havuzu Metrikleri {#connection-pool-metrics}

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

Havuz türü oluşturma sırasında bir kez algılanır. Tanınan havuzlar: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` ve **tarn.js** (kysely'nin `MssqlDialect`'i ve knex tarafından kullanılan havuz — herkese açık `numUsed()`/`numFree()`/`numPendingAcquires()` sayaçları aracılığıyla algılanır; tarn'da `end()` yerine `destroy()` bulunur, bu yüzden içeri aktarırken `DatabasePool` olarak tür dönüştürmesi yapın).

Panoların gerçek veriyi sahte yer tutucudan ayırabilmesi için her sonuç bir `detected` bayrağı taşır:

- Tanınan havuzlar → `detected: true` ile gerçek sayaçlar
- Diğer tüm havuz türleri → statik yer tutucular `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — bunları gerçek kullanım olarak değil, "bilinmiyor" olarak değerlendirin

MSSQL için not: kysely'nin `MssqlDialect`'i tarn havuzunu dahili olarak oluşturur ve dışarıya açmaz; bu nedenle tipik bir kysely MSSQL kurulumunda `createMetricsPool`'a verilecek bir havuz nesnesi yoktur — tarn metriklerini yalnızca tarn havuzunu kendiniz oluşturduğunuzda veya başka bir şekilde elinizde tuttuğunuzda alabilirsiniz.

## Zarif Kapanış {#graceful-shutdown}

### Otomatik Sinyal İşleyicileri {#automatic-signal-handlers}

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

### Manuel Kapanış {#manual-shutdown}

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

### Kapanış Denetleyicisi {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Boşaltma (Drain) Semantiği {#drain-semantics}

`gracefulShutdown` gerçekte şunu yapar: `onShutdown` kancanızı çalıştırır, ardından
tüm işlemi `timeout` ile yarıştırarak `db.destroy()` çağrısını yapar. Bu nedenle boşaltma
davranışı Kysera'dan değil, **sürücünün** destroy yönteminden gelir:

- **Devam eden sorgular: sonlandırılmaz, boşaltılır.** `pg` sürücüsünde
  `destroy()`, ödünç alınmış bağlantıların iade edilmesini bekleyen `pool.end()`
  çağrısıdır — halihazırda çalışan bir sorgu normal şekilde tamamlanır ve kapanış
  sorgu bittikten sonra çözümlenir (canlı PostgreSQL'e karşı bir entegrasyon testiyle
  doğrulanmıştır). `mysql2`'nin `pool.end()` yöntemi de aynı şekilde davranır.
- **Yeni işler: ENGELLENMEZ.** Kapanış sürerken başka kodların sorgu göndermesini
  hiçbir şey durdurmaz; pencereyi kaçıran sorgular "driver has already been destroyed"
  hatasıyla başarısız olur. Denetleyicideki `isShuttingDown()` bir kapı değil,
  kontrol edebileceğiniz bir bayraktır.
- **Zaman aşımında: iptal edilmez, reddedilir.** Boşaltma `timeout` süresinden uzun
  sürerse `gracefulShutdown` reddeder — ancak `db.destroy()` arka planda çalışmaya
  devam eder (bir promise yarışı onu iptal edemez).

Temiz bir boşaltma örüntüsü şudur: **yeni alımı durdur → devam eden işleri bekle →
havuzu kapat**:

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

## API Referansı {#api-reference}

### Sağlık Türleri {#health-types}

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

`GetMetricsOptions`, `MetricsResult` ve `hasDatabaseMetrics` tür koruması için [Veritabanı Metrikleri](#database-metrics) bölümüne bakın.

### Dayanıklılık Türleri {#resilience-types}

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

### CircuitBreaker Sınıfı {#circuitbreaker-class}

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

### Havuz Türleri {#pool-types}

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

### Kapanış Türleri {#shutdown-types}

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

## En İyi Uygulamalar {#best-practices}

1. **Üretimde her zaman sağlık izlemeyi kullanın**
2. **Maksimum dayanıklılık için yeniden deneme ve devre kesiciyi birleştirin**
3. **SLA'nızla eşleşen uygun zaman aşımları ayarlayın**
4. **Bağlantı tükenmesine karşı havuz metriklerini izleyin**
5. **Sızıntıları önlemek için kapanış işleyicilerini erken kaydedin**
