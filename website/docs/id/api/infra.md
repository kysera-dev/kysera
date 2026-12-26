---
title: "@kysera/infra"
description: "Referensi API utilitas infrastruktur"
slug: "/id/docs/api/infra"
locale: "id"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Utilitas infrastruktur untuk Kysera - pemantauan kesehatan, pola ketahanan, dan penghentian terkendali (*graceful shutdown*).

## Instalasi {#installation}

```bash
npm install @kysera/infra kysely
```

## Ringkasan {#overview}

**Dependensi:** `@kysera/core` (peer: `kysely >=0.29.0`)

:::info{title="Tipe Paket"}
Ini adalah **paket utilitas** yang menyediakan fitur infrastruktur dan ketahanan. Paket ini bukan bagian dari pola Repository/DAL - melainkan bekerja langsung dengan instans Kysely.
:::

## Ekspor Modul {#module-exports}

Semuanya tersedia dari root paket, ditambah empat ekspor sub-jalur (*subpath exports*) untuk impor yang lebih spesifik:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` diekspor **hanya** dari sub-jalur `@kysera/infra/resilience`, bukan dari root paket.
:::

## Fitur Utama {#key-features}

- **Pemantauan Kesehatan** - Pemeriksaan konektivitas database beserta pelacakan latensi
- **Logika Percobaan Ulang** - Percobaan ulang otomatis dengan *exponential backoff*
- **Percobaan Ulang Transaksi** - Menjalankan ulang seluruh transaksi saat terjadi kegagalan serialisasi dan *deadlock*
- **Circuit Breaker** - Mencegah kegagalan berantai (*cascading failures*)
- **Penghentian Terkendali** - Penghentian koneksi database secara bersih
- **Metrik Pool** - Pemantauan pool koneksi (`pg`, `mysql2`, `better-sqlite3`, tarn; pool lain melaporkan nilai placeholder statis yang ditandai `detected: false`)

## Mulai Cepat {#quick-start}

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

## Pemantauan Kesehatan {#health-monitoring}

### Pemeriksaan Kesehatan Dasar {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Tingkat Status Kesehatan:**

- `healthy` - Latensi < 100ms
- `degraded` - Latensi 100-500ms
- `unhealthy` - Latensi > 500ms atau koneksi gagal

### Dengan Metrik Pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Pemeriksaan Kesehatan Lanjutan {#extended-health-check}

`performHealthCheck` membungkus `checkDatabaseHealth` dengan objek opsi dan mode verbose:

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

### Pemantauan Berkelanjutan {#continuous-monitoring}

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

`HealthMonitor` mengimplementasikan `Disposable`, sehingga dapat bekerja dengan manajemen sumber daya eksplisit (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Metrik Database {#database-metrics}

`getMetrics` mengagregasi statistik kueri nyata dari database yang dibungkus dengan `withDebug()` dari `@kysera/debug`:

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
`getMetrics` bekerja **hanya** pada database yang dibungkus `withDebug` - jika tidak, fungsi ini akan melempar galat. Gunakan type guard `hasDatabaseMetrics(db)` untuk memeriksa apakah suatu instans database melacak metrik.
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

## Pola Ketahanan {#resilience-patterns}

### Percobaan Ulang dengan Exponential Backoff {#retry-with-exponential-backoff}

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

**Galat Sementara yang Dikenali:**

- Jaringan: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Pembungkus Percobaan Ulang yang Dapat Digunakan Kembali {#reusable-retry-wrapper}

`createRetryWrapper` membungkus sebuah fungsi satu kali sehingga setiap pemanggilan melakukan percobaan ulang dengan opsi yang sama:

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

### Percobaan Ulang Transaksi (Kegagalan Serialisasi & Deadlock) {#transaction-retry-serialization-failures--deadlocks}

Di bawah isolasi `SERIALIZABLE`/`REPEATABLE READ` — atau kapan pun dua
transaksi mengalami *deadlock* — database akan membatalkan salah satunya dan
mengharapkan **aplikasi** menjalankannya ulang. `withTransactionRetry`
menjalankan ulang seluruh callback di dalam **transaksi baru** pada setiap
percobaan, sehingga percobaan yang dibatalkan tidak meninggalkan penulisan
parsial dan percobaan ulang melihat data terkini:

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

**Kode galat yang dicoba ulang** (melalui bawaan `shouldRetry: isSerializationError`):

| Dialek | Kode |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | nomor galat 1205 (korban deadlock) |
| SQLite | `SQLITE_BUSY` (termasuk varian `SQLITE_BUSY_*`) |

Rantai `cause` dari galat yang dibungkus akan ditelusuri (hingga 5 tingkat).
`isSerializationError` sengaja dibuat **lebih sempit** daripada `isTransientError`:
terputusnya koneksi dikecualikan karena transaksi yang terputus di tengah proses
commit mungkin sudah terlanjur di-commit — menjalankannya ulang tidak otomatis aman.

Kysely 0.29.10 dapat menandai galat driver sebagai sudah di-commit. Baik
`withRetry` maupun `withTransactionRetry` menyebarkan galat tersebut tanpa
percobaan lagi, termasuk ketika pembungkus membawa kode yang dapat dicoba ulang
atau `shouldRetry` kustom mengembalikan true. Pertahankan pengecualian asli di
`cause` saat membungkus galat. Penjaga (*guard*) memeriksa `cause` dan
`AggregateError.errors`. Graf galat yang tidak terbaca atau siklik, atau yang
melebihi 32 entri, juga akan memblokir percobaan ulang. Jika hasil commit tidak
diketahui, rekonsiliasikan hasilnya sebelum mengirimkan penulisan lain.

Nilai bawaan berbeda dari `withRetry` untuk hal yang penting dalam konflik:
`delayMs: 100`, `maxDelayMs: 2000` (tetap menggunakan *exponential backoff* + *jitter*),
`maxAttempts: 3`.

Dua aturan untuk callback:

1. **Harus aman untuk dijalankan ulang.** Jauhkan efek samping eksternal (publikasi
   antrean, panggilan HTTP) di luar callback, atau buat efek samping tersebut idempoten.
2. **Atur isolasi di dalam callback jika Anda memerlukannya** — jalankan
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (atau `REPEATABLE READ`) sebagai
   pernyataan pertama; setiap percobaan ulang menerapkannya kembali karena setiap
   percobaan adalah transaksi yang benar-benar baru.

Bekerja dengan `Kysely<DB>` maupun `KyseraExecutor<DB>` — fungsi ini hanya
memanggil `db.transaction().execute(fn)`, sehingga executor yang dibungkus plugin
tetap menjaga pluginnya tetap aktif di dalam setiap percobaan.

### Circuit Breaker {#circuit-breaker}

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

**Status Sirkuit:**

- `closed` - Operasi normal
- `open` - Terlalu banyak kegagalan, permintaan langsung gagal
- `half-open` - Menguji pemulihan, mengizinkan satu permintaan

**Kontrak Konkurensi:**
- `execute()`, `reset()`, dan `forceOpen()` menserialisasi transisi status melalui mutex internal - itulah sebabnya metode-metode ini bersifat async
- `getState()`, `isOpen()`, dan `isClosed()` adalah pembacaan snapshot sinkron (JavaScript bersifat *single-threaded*, sehingga pembacaan bersifat atomik dan tidak memerlukan mutex)
- Aman digunakan di berbagai permintaan yang berjalan bersamaan

**CircuitBreakerError:**

`execute()` menolak dengan `CircuitBreakerError` ketika sirkuit terbuka (`'Circuit breaker is open'`) atau saat permintaan uji *half-open* sedang berjalan (`'Circuit breaker is testing recovery'`). Kelas ini mewarisi `DatabaseError` dari `@kysera/core` dan hanya diekspor dari sub-jalur `@kysera/infra/resilience`.

### Ketahanan Gabungan {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Metrik Pool Koneksi {#connection-pool-metrics}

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

Tipe pool dideteksi satu kali saat pembuatan. Pool yang dikenali: `pg` (PostgreSQL), `mysql2`, `better-sqlite3`, dan **tarn.js** (pool yang digunakan oleh `MssqlDialect` milik Kysely dan knex — dideteksi melalui penghitung publik `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn memiliki `destroy()` alih-alih `end()`, jadi lakukan cast ke `DatabasePool` saat memasukkannya).

Setiap hasil membawa penanda `detected` agar dasbor dapat membedakan data nyata dari *stub*:

- Pool yang dikenali → penghitung nyata dengan `detected: true`
- Tipe pool lainnya → placeholder statis `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — perlakukan ini sebagai "tidak diketahui", bukan sebagai utilisasi nyata

Catatan untuk MSSQL: `MssqlDialect` milik Kysely membuat pool tarn secara internal dan tidak mengeksposnya, sehingga pada penyiapan MSSQL Kysely pada umumnya tidak ada objek pool yang dapat diberikan ke `createMetricsPool` — Anda hanya mendapatkan metrik tarn jika Anda membuat atau menyimpan sendiri pool tarn tersebut.

## Penghentian Terkendali {#graceful-shutdown}

### Penangan Sinyal Otomatis {#automatic-signal-handlers}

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

### Penghentian Manual {#manual-shutdown}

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

### Pengontrol Penghentian {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Semantik Pengurasan {#drain-semantics}

Apa yang sebenarnya dilakukan `gracefulShutdown`: menjalankan hook `onShutdown` Anda,
lalu memanggil `db.destroy()`, sambil memperlombakan semuanya terhadap `timeout`.
Oleh karena itu, perilaku pengurasan (*draining*) berasal dari `destroy` milik **driver**,
bukan dari Kysera:

- **Kueri yang sedang berjalan: dikuras, bukan dihentikan paksa.** Pada driver `pg`,
  `destroy()` adalah `pool.end()`, yang menunggu hingga koneksi yang sedang dipakai
  dikembalikan — kueri yang sudah berjalan akan selesai secara normal dan penghentian
  terpenuhi setelahnya (terverifikasi oleh uji integrasi terhadap PostgreSQL langsung).
  `pool.end()` milik `mysql2` berperilaku sama.
- **Pekerjaan baru: TIDAK diblokir.** Tidak ada yang menghentikan kode lain untuk
  mengirimkan kueri saat penghentian sedang berlangsung; kueri yang melewati batas waktu
  akan gagal dengan "driver has already been destroyed". `isShuttingDown()` pada
  pengontrol hanyalah penanda yang dapat Anda periksa, bukan penghalang.
- **Saat timeout: ditolak, bukan dibatalkan.** Jika pengurasan memakan waktu lebih lama
  dari `timeout`, `gracefulShutdown` akan menolak (*reject*) — tetapi `db.destroy()`
  tetap berjalan di latar belakang (perlombaan promise tidak dapat membatalkannya).

Pola untuk pengurasan yang bersih adalah: **hentikan masukan → tunggu pekerjaan yang sedang berjalan →
hentikan pool**:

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

## Referensi API {#api-reference}

### Tipe Kesehatan {#health-types}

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

Lihat [Metrik Database](#database-metrics) untuk `GetMetricsOptions`, `MetricsResult`, dan type guard `hasDatabaseMetrics`.

### Tipe Ketahanan {#resilience-types}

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

### Kelas CircuitBreaker {#circuitbreaker-class}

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

### Tipe Pool {#pool-types}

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

### Tipe Penghentian {#shutdown-types}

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

## Praktik Terbaik {#best-practices}

1. **Selalu gunakan pemantauan kesehatan di produksi**
2. **Gabungkan percobaan ulang dan circuit breaker** untuk ketahanan maksimal
3. **Atur batas waktu yang tepat** sesuai dengan SLA Anda
4. **Pantau metrik pool** untuk mendeteksi kehabisan koneksi
5. **Daftarkan penangan penghentian sejak awal** untuk mencegah kebocoran sumber daya
