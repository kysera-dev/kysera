---
title: "@kysera/debug"
description: "Hata ayıklama yardımcı araçları API referansı"
slug: "/tr/docs/api/debug"
locale: "tr"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Kysera için hata ayıklama yardımcı araçları — sorgu günlükleme, profilleme, SQL biçimlendirme ve performans analizi.

## Kurulum {#installation}

```bash
npm install @kysera/debug
```

## Genel Bakış {#overview}

**Bağımlılıklar:** @kysera/core (eş bağımlılık: kysely >=0.29.0)

:::info{title="Paket Türü"}
Bu, hata ayıklama ve izleme özellikleri sunan bir **yardımcı araç paketidir**. Repository/DAL deseninin bir parçası değildir — Kysely örneklerini doğrudan sarmalar.
:::

## Temel Özellikler {#key-features}

- **Sorgu Günlükleme** - SQL sorgularının ve çalışma sürelerinin otomatik günlüklenmesi
- **Performans Metrikleri** - Sorgu performansı verilerini toplama ve analiz etme
- **Yavaş Sorgu Tespiti** - Yavaş veritabanı sorgularını belirleme ve uyarı üretme
- **SQL Biçimlendirme** - Daha iyi okunabilirlik için SQL'i biçimlendirme ve vurgulama
- **Sorgu Profilleme** - İstatistiklerle ayrıntılı performans analizi
- **Dairesel Tampon (Circular Buffer)** - Bellek açısından verimli metrik depolama

## Hızlı Başlangıç {#quick-start}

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

Bir Kysely veritabanı örneğini hata ayıklama yetenekleriyle sarmalar.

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

:::caution{title="Sorgu verileri"}
`logParams: false` parametre günlüklemeyi bastırır. Bellek içi metrik tamponu yine de bağlanan değerleri içerir. Ham metrikleri paylaşılan günlüklere dışa aktarmaktan kaçının. Sıradan SQL günlüklerini susturmak için `logQuery: false` ayarlayın ve yavaş sorgu SQL'lerinin de korunması gerekiyorsa güvenli bir `onSlowQuery` geri çağrısı sağlayın.
:::

`logParams: true` ile bigint değerleri ondalık dizeler olarak günlüklenir. Döngüler ve hata fırlatan `toJSON` kancaları `<unserializable>` üretir. Hata fırlatan veya reddeden bir tanılama günlükleyicisi ya da yavaş sorgu geri çağrısı, tamamlanmış bir veritabanı işlemini başarısız bir işleme dönüştürmez.

### DebugDatabase Metotları {#debugdatabase-methods}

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

Ayrıntılı performans analizi için gelişmiş profilleyici.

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

Limite ulaşıldığında kaydedilen en eski sorguların üzerine yazılır (bir [CircularBuffer](#circularbuffer) tarafından desteklenir).

### QueryProfiler Metotları {#queryprofiler-methods}

| Metot                       | Döndürdüğü Tür    | Açıklama                                              |
| --------------------------- | ----------------- | ----------------------------------------------------- |
| `record(metrics)`           | `void`            | Bir sorgu çalışmasını kaydeder                        |
| `getSummary()`              | `ProfilerSummary` | Toplanmış istatistikleri alır                         |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Eşik değerinden (ms) daha yavaş sorguları alır        |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | En yavaş ilk N sorguyu alır                           |
| `clear()`                   | `void`            | Kaydedilen tüm sorguları temizler                     |
| `count` (getter)            | `number`          | Kaydedilen sorgu sayısını alır                        |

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

Metrik depolamayı destekleyen sabit boyutlu halka tampon (ring buffer) bağımsız kullanım için dışa aktarılır. Dolduğunda en eski girdinin üzerine yazılır.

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

| Üye                 | Döndürdüğü Tür | Açıklama                                                      |
| ------------------- | -------------- | ------------------------------------------------------------- |
| `add(item)`         | `void`         | Bir öğe ekler, dolduğunda en eskisinin üzerine yazar - O(1)   |
| `getOrdered()`      | `T[]`          | Kronolojik sırayla öğelerin kopyası - O(n)                    |
| `getRaw()`          | `T[]`          | Depolama sırasıyla öğelerin kopyası - O(n)                    |
| `clear()`           | `void`         | Tüm öğeleri kaldırır                                          |
| `size` (getter)     | `number`       | Geçerli öğe sayısı                                            |
| `capacity` (getter) | `number`       | Maksimum öğe sayısı                                           |
| `isFull` (getter)   | `boolean`      | Tamponun kapasiteye ulaşıp ulaşmadığı                         |
| `isEmpty` (getter)  | `boolean`      | Tamponda hiç öğe olup olmadığı                                |

`maxSize` pozitif bir tam sayı değilse kurucu (constructor) hata fırlatır.

## SQL Biçimlendirme Fonksiyonları {#sql-formatting-functions}

### formatSQL() {#formatsql}

Ana anahtar sözcüklerden önce yeni satırlar ekleyerek SQL'i biçimlendirir.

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

İç içe sorgular için girintileme ile SQL'i biçimlendirir.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Gereksiz boşlukları kaldırır.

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

Terminal için SQL anahtar sözcüklerini ANSI renk kodlarıyla vurgular.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Kullanım Örnekleri {#usage-examples}

### Yavaş Sorgu Tespiti {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Üretim Ortamında İzleme {#production-monitoring}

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

### Özel Günlükleyici {#custom-logger}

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

## Performans Değerlendirmeleri {#performance-considerations}

### Bellek Yönetimi {#memory-management}

Hata ayıklama eklentisi, verimli metrik depolama için bir **dairesel tampon** kullanır:

- Varsayılan limit: 1000 metrik
- Limite ulaşıldığında en eski metriklerin üzerine otomatik olarak yazılır
- `maxMetrics` seçeneği üzerinden yapılandırılır
- **O(1) ekleme** - dizi kaydırma veya yeniden bellek ayırma yoktur
- **O(n) okuma** - `getMetrics()`, girdileri kronolojik sıraya göre kopyalar (başa sarma durumunu yönetir)
- Minimum bellek yükü - sabit boyutlu dizi
- Dizi yeniden boyutlandırmasından kaynaklanan çöp toplama (garbage collection) baskısı yoktur

### Üretim Ortamında Kullanım {#production-usage}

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
