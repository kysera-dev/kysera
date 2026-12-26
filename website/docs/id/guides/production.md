---
title: "Operasional Produksi"
description: "Pemeriksaan kesehatan, metrik pool, percobaan ulang, circuit breaker, dan penghentian bertahap dengan @kysera/infra"
slug: "/id/docs/guides/production"
locale: "id"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Operasional Produksi {#production-operations}

`@kysera/infra` memaketkan blok penyusun operasional yang dibutuhkan layanan berbasis database di lingkungan produksi: pemeriksaan kesehatan (*health check*), metrik *connection pool*, percobaan ulang dengan *backoff*, *circuit breaker*, dan penghentian bertahap (*graceful shutdown*). Paket ini tidak memiliki dependensi runtime pihak ketiga dan dapat bekerja dengan dialek Kysely apa pun.

```bash
pnpm add @kysera/infra
```

Semuanya tersedia dari root paket, dan setiap modul juga diekspos sebagai subpath untuk impor yang lebih terperinci:

| Subpath                    | Isi                                                            |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` diekspor **hanya** dari subpath `@kysera/infra/resilience`, bukan dari root paket. Impor dari sana saat Anda memerlukan pemeriksaan `instanceof`.

:::

## Pemeriksaan Kesehatan {#health-checks}

`checkDatabaseHealth` menjalankan kueri ping ringan (`SELECT 1`, dengan batas waktu 5 detik) dan mengklasifikasikan hasilnya berdasarkan latensi: di bawah 100&nbsp;ms adalah `healthy`, di bawah 500&nbsp;ms adalah `degraded`, lebih lambat dari itu — atau terjadi galat apa pun — adalah `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Bentuk hasilnya:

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

`performHealthCheck` adalah varian lanjutan yang menerima objek opsi (`HealthCheckOptions`): `pool` untuk metrik koneksi, `verbose` untuk menyertakan diagnostik tambahan (field `databaseVersion` saat ini masih berupa placeholder), dan `logger` kustom.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Metrik Pool {#pool-metrics}

`createMetricsPool` membungkus *connection pool* driver (tanpa mengubahnya) dan menambahkan metode `getMetrics()` yang mengembalikan `{ total, active, idle, waiting }`. Teruskan pool yang sudah dibungkus ke fungsi pemeriksaan kesehatan untuk mendapatkan `poolMetrics` di dalam hasil.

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

Deteksi driver terjadi satu kali, saat pembuatan:

- **`pg`** (PostgreSQL) — metrik nyata dari `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — metrik nyata dari daftar koneksi internal; `waiting` selalu `0` (mysql2 tidak mengeksposnya)
- **`better-sqlite3`** — SQLite tidak memiliki pooling; melaporkan satu koneksi statis (`total: 1`)
- **tarn.js** (pool di balik `MssqlDialect` milik kysely dan knex) — metrik nyata dari `numUsed()` / `numFree()` / `numPendingAcquires()`, jika Anda memegang objek pool-nya sendiri (`MssqlDialect` milik kysely membangun tarn pool secara internal dan tidak mengeksposnya)
- **Lainnya** — nilai placeholder statis (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Setiap hasil menyertakan `detected: boolean` — `true` jika angka berasal dari pool yang dikenali, `false` untuk nilai placeholder. Berikan peringatan pada saturasi nyata, jangan pernah pada angka dengan `detected: false`.

## Pemantauan Berkelanjutan {#continuous-monitoring}

`HealthMonitor` menjalankan `checkDatabaseHealth` pada suatu interval dan melaporkan setiap hasil ke sebuah callback. Pemeriksaan yang tumpang tindih akan dilewati (jika satu pemeriksaan melebihi durasi interval, *tick* berikutnya akan dibuang alih-alih ditumpuk).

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

`HealthMonitor` mengimplementasikan `Disposable`, sehingga dengan manajemen sumber daya eksplisit (TypeScript 5.2+) monitor akan berhenti sendiri saat cakupan (*scope*) berakhir:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Percobaan Ulang dengan Backoff {#retry-with-backoff}

`withRetry` mengeksekusi ulang sebuah fungsi pada kegagalan sementara (*transient failure*) dengan *exponential backoff* dan *jitter*:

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

`RetryOptions` dan nilai default-nya:

| Opsi           | Default            | Arti                                                                  |
| -------------- | ------------------ | --------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Total percobaan (minimal harus 1)                                     |
| `delayMs`      | `1000`             | Jeda awal antarpercobaan                                              |
| `maxDelayMs`   | `30000`            | Batas atas untuk *exponential backoff* (harus ≥ `delayMs`)            |
| `backoff`      | `true`             | *Exponential backoff* (`delayMs * 2^attempt`)                         |
| `jitterFactor` | `0.25`             | Mengacak setiap jeda sebesar ±25% untuk menghindari *thundering herd* |
| `shouldRetry`  | `isTransientError` | Predikat yang menentukan apakah suatu galat dapat dicoba ulang        |
| `onRetry`      | —                  | Callback `(attempt, error)` sebelum setiap percobaan ulang            |

Predikat default, `isTransientError`, memeriksa `code` milik galat (dan `number`, untuk MSSQL) terhadap kelompok galat sementara yang diketahui:

- **Jaringan**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: kelas kegagalan koneksi (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), kegagalan serialisasi `40001`, deadlock `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: timeout (`-2`), deadlock (`1205`), lock timeout (`1222`), galat koneksi (`-1`, `233`, `10054`, `10053`)

Untuk membuat fungsi percobaan ulang yang dapat digunakan kembali alih-alih membungkus setiap titik pemanggilan, gunakan `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Mencoba Ulang Seluruh Transaksi {#retrying-whole-transactions}

`withRetry` menjalankan ulang sebuah *fungsi*; hal itu keliru untuk transaksi yang kalah dalam persaingan serialisasi — transaksi yang gagal akan di-*rollback*, dan percobaan ulangnya harus berupa **transaksi baru** yang membaca ulang data terkini. Gunakan `withTransactionRetry` untuk itu:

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

Fungsi ini hanya mencoba ulang galat "jalankan ulang saya" yang sebenarnya (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (korban deadlock), SQLite `SQLITE_BUSY*`. Galat koneksi sengaja **tidak** dicoba ulang — transaksi yang terputus di tengah commit mungkin sudah ter-commit, sehingga menjalankannya ulang secara membabi buta dapat menerapkannya dua kali. Jauhkan efek samping eksternal (email, penerbitan antrean) dari callback: setiap percobaan mengeksekusinya ulang dari awal.

## Circuit Breaker {#circuit-breaker}

`CircuitBreaker` gagal dengan cepat (*fail fast*) setelah ambang batas kegagalan tercapai, alih-alih terus membombardir database yang sudah mati. Statusnya: `closed` (normal), `open` (langsung menolak), `half-open` (setelah `resetTimeMs`, satu permintaan uji coba diizinkan lewat; keberhasilan menutup sirkuit, kegagalan membukanya kembali). Keberhasilan saat berstatus `closed` mereset penghitung kegagalan beruntun.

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

Inspeksi bersifat sinkron; mutasi status bersifat asinkron (dilindungi mutex):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Percobaan ulang dan breaker berpadu secara alami — lakukan percobaan ulang *di dalam* breaker sehingga percobaan ulang dihitung sebagai satu panggilan yang dilindungi:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Penghentian Bertahap {#graceful-shutdown}

`gracefulShutdown` menjalankan hook `onShutdown` opsional, lalu `db.destroy()`, berpacu dengan batas waktu (default 30 detik; akan menolak dengan galat timeout jika terlampaui). `registerShutdownHandlers` menghubungkan ini ke sinyal proses:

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

Saat menerima sinyal, fungsi ini menutup database dan keluar dengan kode 0 (atau 1 jika gagal). Sinyal duplikat selama proses penghentian diabaikan. Pada runtime tanpa dukungan sinyal proses, fungsi ini mencatat peringatan dan tidak mendaftarkan apa pun — gunakan `createShutdownController` untuk kontrol manual di sana:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` adalah pembungkus `db.destroy()` biasa demi kesimetrisan.

### Apa yang Benar-Benar Dikuras (dan yang Tidak) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` menambahkan batas waktu dan sebuah hook di sekitar `db.destroy()` — pengurasannya (*draining*) sendiri adalah perilaku dari driver:

- **Kueri yang sedang berjalan diselesaikan.** `destroy()` pada driver `pg` adalah `pool.end()`, yang menunggu koneksi yang sedang dipakai alih-alih mematikannya paksa (terverifikasi oleh uji integrasi terhadap PostgreSQL langsung); `mysql2` berperilaku sama.
- **Kueri baru tidak diblokir.** Apa pun yang dikirim setelah `destroy` dimulai akan gagal dengan pesan "driver has already been destroyed". Penghentian bukan merupakan gerbang permintaan.
- **`timeout` melakukan penolakan, bukan pembatalan.** Setelah penolakan timeout, `destroy()` yang mendasarinya tetap berlanjut di latar belakang.

Jadi urutan pengurasan ada di tangan Anda: **hentikan penerimaan masuk terlebih dahulu** (tutup server HTTP, berhenti menarik pekerjaan), **tunggu pekerjaan yang sedang berjalan selesai**, baru kemudian panggil `gracefulShutdown` — itulah tujuan sebenarnya dari hook `onShutdown`.

## Metrik Kueri {#query-metrics}

`getMetrics` dari `@kysera/infra/health` mengagregasi statistik kueri nyata — tetapi hanya dari database yang dibungkus dengan `withDebug` dari [`@kysera/debug`](/id/docs/api/debug), yang bertugas mengumpulkan waktu eksekusi per kueri.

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

`getMetrics` **melempar galat** jika instans tidak dibungkus dengan `withDebug` — tidak ada yang bisa diagregasi jika sebaliknya. Jaga dengan `hasDatabaseMetrics(db)` ketika pembungkusan bersifat kondisional (mis. hanya diaktifkan di staging).

:::

## Menggabungkan Semuanya {#putting-it-together}

Bootstrap produksi minimal yang menggabungkan bagian-bagian tersebut:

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

Ekspos pemeriksaan kesehatan pada sebuah endpoint (`/healthz` yang mengembalikan 200/503 berdasarkan `result.status`) dan Anda mendapatkan siklus penuh: pemeriksaan keaktifan (*liveness*) untuk orkestrator Anda, metrik untuk perencanaan kapasitas, ketahanan terhadap gangguan sementara, dan penutupan koneksi yang bersih saat deploy.

## Terkait {#related}

- [Praktik Terbaik](/id/docs/guides/best-practices) — pola produksi umum
- [Referensi API @kysera/infra](/id/docs/api/infra)
- [Referensi API @kysera/debug](/id/docs/api/debug) — pencatatan log dan pembuatan profil kueri
- [Pemecahan Masalah](/id/docs/guides/troubleshooting)
