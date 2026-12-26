---
title: "@kysera/debug"
description: "Referensi API utilitas debug"
slug: "/id/docs/api/debug"
locale: "id"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Utilitas debug untuk Kysera - pencatatan kueri, pemrofilan, pemformatan SQL, dan analisis performa.

## Instalasi {#installation}

```bash
npm install @kysera/debug
```

## Ringkasan {#overview}

**Dependensi:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Jenis Paket"}
Ini adalah **paket utilitas** yang menyediakan fitur debug dan pemantauan. Paket ini bukan bagian dari pola Repository/DAL - paket ini membungkus instans Kysely secara langsung.
:::

## Fitur Utama {#key-features}

- **Pencatatan Kueri** - Pencatatan otomatis kueri SQL dan waktu eksekusi
- **Metrik Performa** - Mengumpulkan dan menganalisis data performa kueri
- **Deteksi Kueri Lambat** - Mengidentifikasi dan memberi peringatan pada kueri basis data yang lambat
- **Pemformatan SQL** - Memformat dan menyorot SQL untuk keterbacaan yang lebih baik
- **Pemrofilan Kueri** - Analisis performa terperinci dengan statistik
- **Circular Buffer** - Penyimpanan metrik yang hemat memori

## Mulai Cepat {#quick-start}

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

Membungkus instans basis data Kysely dengan kemampuan debug.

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

:::caution{title="Data kueri"}
`logParams: false` menekan pencatatan parameter. Buffer metrik dalam memori tetap menyertakan nilai yang diikat. Hindari mengekspor metrik mentah ke log bersama. Atur `logQuery: false` untuk membungkam log SQL biasa dan berikan callback `onSlowQuery` yang aman jika SQL kueri lambat juga memerlukan perlindungan.
:::

Dengan `logParams: true`, nilai bigint dicatat sebagai string desimal. Siklus dan hook `toJSON` yang melempar error menghasilkan `<unserializable>`. Logger diagnostik atau callback kueri lambat yang melempar error atau menolak promise tidak mengubah operasi basis data yang telah selesai menjadi operasi yang gagal.

### Metode DebugDatabase {#debugdatabase-methods}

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

Profiler lanjutan untuk analisis performa terperinci.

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

Ketika batas tercapai, kueri terlama yang tercatat akan ditimpa (didukung oleh [CircularBuffer](#circularbuffer)).

### Metode QueryProfiler {#queryprofiler-methods}

| Metode                      | Mengembalikan     | Deskripsi                                        |
| --------------------------- | ----------------- | ------------------------------------------------ |
| `record(metrics)`           | `void`            | Mencatat eksekusi kueri                          |
| `getSummary()`              | `ProfilerSummary` | Mendapatkan statistik teragregasi                |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Mendapatkan kueri yang lebih lambat dari ambang (ms) |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Mendapatkan N kueri terlambat teratas            |
| `clear()`                   | `void`            | Menghapus semua kueri yang tercatat              |
| `count` (getter)            | `number`          | Mendapatkan jumlah kueri yang tercatat           |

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

Ring buffer berukuran tetap yang mendukung penyimpanan metrik diekspor untuk penggunaan mandiri. Saat penuh, entri terlama akan ditimpa.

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

| Anggota            | Mengembalikan | Deskripsi                                                  |
| ------------------ | ------------- | ---------------------------------------------------------- |
| `add(item)`        | `void`        | Menambahkan item, menimpa yang terlama saat penuh - O(1)   |
| `getOrdered()`     | `T[]`         | Salinan item dalam urutan kronologis - O(n)                |
| `getRaw()`         | `T[]`         | Salinan item dalam urutan penyimpanan - O(n)               |
| `clear()`          | `void`        | Menghapus semua item                                       |
| `size` (getter)    | `number`      | Jumlah item saat ini                                       |
| `capacity` (getter)| `number`      | Jumlah item maksimum                                       |
| `isFull` (getter)  | `boolean`     | Apakah buffer berada pada kapasitas penuh                  |
| `isEmpty` (getter) | `boolean`     | Apakah buffer tidak memiliki item                          |

Konstruktor akan melempar error jika `maxSize` bukan bilangan bulat positif.

## Fungsi Pemformatan SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Memformat SQL dengan baris baru sebelum kata kunci utama.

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

Memformat SQL dengan indentasi untuk kueri bersarang.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Menghapus spasi kosong yang tidak perlu.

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

Menyorot kata kunci SQL dengan kode warna ANSI untuk terminal.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Contoh Penggunaan {#usage-examples}

### Deteksi Kueri Lambat {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Pemantauan Produksi {#production-monitoring}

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

### Logger Kustom {#custom-logger}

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

## Pertimbangan Performa {#performance-considerations}

### Manajemen Memori {#memory-management}

Plugin debug menggunakan **circular buffer** untuk penyimpanan metrik yang efisien:

- Batas default: 1000 metrik
- Metrik terlama ditimpa secara otomatis saat batas tercapai
- Konfigurasikan melalui opsi `maxMetrics`
- **Penyisipan O(1)** - tanpa pergeseran atau realokasi array
- **Pengambilan O(n)** - `getMetrics()` menyalin entri ke dalam urutan kronologis (menangani wrap-around)
- Overhead memori minimal - array berukuran tetap
- Tidak ada tekanan garbage collection akibat perubahan ukuran array

### Penggunaan Produksi {#production-usage}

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
