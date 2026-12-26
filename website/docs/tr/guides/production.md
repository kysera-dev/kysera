---
title: "Üretim Ortamı Operasyonları"
description: "@kysera/infra ile sağlık kontrolleri, havuz metrikleri, yeniden deneme, devre kesiciler ve kontrollü kapatma"
slug: "/tr/docs/guides/production"
locale: "tr"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Üretim Ortamı Operasyonları {#production-operations}

`@kysera/infra`, veritabanı destekli bir servisin üretim ortamında ihtiyaç duyduğu operasyonel yapı taşlarını bir araya getirir: sağlık kontrolleri, bağlantı havuzu metrikleri, geri çekilme (backoff) ile yeniden deneme, devre kesici (circuit breaker) ve kontrollü kapatma (graceful shutdown). Üçüncü taraf çalışma zamanı bağımlılığı yoktur ve herhangi bir Kysely lehçesiyle (dialect) çalışır.

```bash
pnpm add @kysera/infra
```

Her şey paket kökünden dışa aktarılır ve her modül daha ayrıntılı içe aktarmalar için bir alt yol (subpath) olarak da sunulur:

| Alt Yol                    | İçerik                                                         |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` **yalnızca** `@kysera/infra/resilience` alt yolundan dışa aktarılır, paket kökünden aktarılmaz. `instanceof` kontrollerine ihtiyacınız olduğunda oradan içe aktarın.

:::

## Sağlık Kontrolleri {#health-checks}

`checkDatabaseHealth` hafif bir ping sorgusu (`SELECT 1`, 5 saniyelik zaman aşımı ile) çalıştırır ve sonucu gecikmeye göre sınıflandırır: 100&nbsp;ms'nin altı `healthy`, 500&nbsp;ms'nin altı `degraded`, bundan daha yavaş herhangi bir durum — veya herhangi bir hata — `unhealthy` olarak değerlendirilir.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Sonuç yapısı:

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

`performHealthCheck`, bir seçenekler nesnesi (`HealthCheckOptions`) alan genişletilmiş bir varyanttır: bağlantı metrikleri için `pool`, ek tanılama bilgilerini dahil etmek için `verbose` (`databaseVersion` alanı şu anda bir yer tutucudur) ve özel bir `logger`.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Havuz Metrikleri {#pool-metrics}

`createMetricsPool`, bir sürücü bağlantı havuzunu (onu değiştirmeden) sarmalar ve `{ total, active, idle, waiting }` döndüren bir `getMetrics()` metodu ekler. Sonuçlarda `poolMetrics` almak için sarmalanmış havuzu sağlık kontrolü fonksiyonlarına geçirin.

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

Sürücü algılama işlemi oluşturma sırasında bir kez yapılır:

- **`pg`** (PostgreSQL) — `totalCount` / `idleCount` / `waitingCount` üzerinden gerçek metrikler
- **`mysql2`** — dahili bağlantı listelerinden gerçek metrikler; `waiting` her zaman `0` değerindedir (mysql2 bunu dışa açmaz)
- **`better-sqlite3`** — SQLite'ta havuzlama yoktur; statik tek bir bağlantı bildirir (`total: 1`)
- **tarn.js** (Kysely'nin `MssqlDialect` ve knex arkasındaki havuz) — havuz nesnesini kendiniz tutuyorsanız `numUsed()` / `numFree()` / `numPendingAcquires()` üzerinden gerçek metrikler (Kysely'nin `MssqlDialect` yapısı tarn havuzunu dahili olarak oluşturur ve dışa açmaz)
- **Diğer her şey** — statik yer tutucu değerler (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Her sonuç `detected: boolean` alanını içerir — sayılar tanınan bir havuzdan geldiğinde `true`, yer tutucu değerler için `false`. Alarmları gerçek doygunluk üzerine kurun, asla `detected: false` olan sayılar üzerine kurmayın.

## Sürekli İzleme {#continuous-monitoring}

`HealthMonitor`, belirli aralıklarla `checkDatabaseHealth` çalıştırır ve her sonucu bir geri çağırma (callback) fonksiyonuna bildirir. Çakışan kontroller atlanır (bir kontrol belirlenen aralığı aşarsa, bir sonraki tetikleme yığılmak yerine düşürülür).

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

`HealthMonitor`, `Disposable` arayüzünü uygular; bu nedenle açık kaynak yönetimi (TypeScript 5.2+) ile kapsamdan çıkıldığında kendisini durdurur:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Beklemeli Yeniden Deneme {#retry-with-backoff}

`withRetry`, geçici hatalarda bir fonksiyonu üstel geri çekilme (exponential backoff) ve titreşim (jitter) ile yeniden çalıştırır:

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

`RetryOptions` ve varsayılan değerleri:

| Seçenek        | Varsayılan         | Anlamı                                                         |
| -------------- | ------------------ | -------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Toplam deneme sayısı (en az 1 olmalıdır)                       |
| `delayMs`      | `1000`             | Denemeler arasındaki ilk gecikme                               |
| `maxDelayMs`   | `30000`            | Üstel geri çekilme üst sınırı (`delayMs` değerinden ≥ olmalı)  |
| `backoff`      | `true`             | Üstel geri çekilme (`delayMs * 2^attempt`)                     |
| `jitterFactor` | `0.25`             | Yığılma etkisini önlemek için her gecikmeyi ±%25 rastgeleleştirir |
| `shouldRetry`  | `isTransientError` | Bir hatanın yeniden denenebilir olup olmadığına karar veren koşul |
| `onRetry`      | —                  | Her yeniden denemeden önce çağrılan `(attempt, error)` geri çağırması |

Varsayılan koşul olan `isTransientError`, hatanın `code` (ve MSSQL için `number`) alanını bilinen geçici hata ailelerine karşı kontrol eder:

- **Ağ**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: bağlantı hatası sınıfı (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), serileştirme hatası `40001`, kilitlenme (deadlock) `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: zaman aşımı (`-2`), kilitlenme (`1205`), kilit zaman aşımı (`1222`), bağlantı hataları (`-1`, `233`, `10054`, `10053`)

Çağrı noktalarını tek tek sarmalamak yerine yeniden kullanılabilir bir yeniden deneme fonksiyonu oluşturmak için `createRetryWrapper` kullanın:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Tüm İşlemleri Yeniden Deneme {#retrying-whole-transactions}

`withRetry` bir *fonksiyonu* yeniden çalıştırır; bu, serileştirme yarışını kaybeden
işlemler (transactions) için yanlıştır — başarısız işlem geri alınır (rollback) ve
yeniden denemenin güncel verileri yeniden okuyan **yeni bir işlem** olması gerekir.
Bunun için `withTransactionRetry` kullanın:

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

Yalnızca gerçek "beni yeniden çalıştır" hatalarını (`isSerializationError`) yeniden dener: PostgreSQL
`40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (deadlock kurbanı), SQLite
`SQLITE_BUSY*`. Bağlantı hataları kasıtlı olarak yeniden **denenmez** —
commit sırasında kopan bir işlem aslında işlenmiş olabilir, bu yüzden körü körüne yeniden
çalıştırmak işlemi iki kez uygulayabilir. Dış yan etkileri (e-posta gönderimi, kuyruk yayınları)
geri çağırma fonksiyonunun dışında tutun: her deneme fonksiyonu en baştan yeniden çalıştırır.

## Devre Kesici {#circuit-breaker}

`CircuitBreaker`, zaten çökmüş olan bir veritabanına yüklenmek yerine, belirli bir hata eşiğine ulaşıldığında hızlıca hata verir (fail fast). Durumlar: `closed` (normal), `open` (hemen reddeder), `half-open` (`resetTimeMs` sonrasında tek bir yoklama isteğinin geçmesine izin verilir; başarı devreyi kapatır, başarısızlık yeniden açar). Devre kapalıyken alınan bir başarı, ardışık hata sayacını sıfırlar.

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

Durum incelemesi senkrondur; durum değişikliği asenkrondur (mutex korumalı):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Yeniden deneme ve devre kesici doğal biçimde birleşir — yeniden denemelerin tek bir korumalı çağrı sayılması için yeniden denemeyi devre kesicinin *içine* yerleştirin:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Kontrollü Kapatma {#graceful-shutdown}

`gracefulShutdown` isteğe bağlı bir `onShutdown` kancası çalıştırır, ardından `db.destroy()` çağrısını bir zaman aşımına karşı yarıştırır (varsayılan 30 sn; aşılırsa zaman aşımı hatası ile reddeder). `registerShutdownHandlers` bunu süreç sinyallerine bağlar:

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

Bir sinyal geldiğinde veritabanını kapatır ve 0 (veya hata durumunda 1) koduyla çıkış yapar. Kapatma sırasında gelen yinelenen sinyaller yok sayılır. Süreç sinyali desteği olmayan çalışma zamanlarında bir uyarı günlüğe kaydeder ve hiçbir şey kaydetmez — bu ortamlarda manuel kontrol için `createShutdownController` kullanın:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)`, simetri sağlamak için sade bir `db.destroy()` sarmalayıcısıdır.

### Gerçekte Neler Boşaltılır (ve Neler Boşaltılmaz) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown`, `db.destroy()` etrafına bir zaman aşımı ve bir kanca ekler —
boşaltma (draining) işleminin kendisi sürücünün davranışına bağlıdır:

- **Devam eden sorgular tamamlanır.** `pg` sürücüsünün `destroy()` metodu
  `pool.end()` çağrısıdır; bu da kullanımdaki bağlantıları sonlandırmak yerine
  tamamlanmasını bekler (canlı PostgreSQL üzerinde entegrasyon testi ile doğrulanmıştır);
  `mysql2` de aynı şekilde davranır.
- **Yeni sorgular engellenmez.** Yok etme (destroy) başladıktan sonra gönderilen her sorgu
  "driver has already been destroyed" hatasıyla başarısız olur. Kapatma bir istek
  kapısı (request gate) değildir.
- **`timeout` işlemi reddeder, iptal etmez.** Bir zaman aşımı reddinden sonra,
  alttaki `destroy()` arka planda çalışmaya devam eder.

Dolayısıyla boşaltma sırası size aittir: **önce yeni girişleri durdurun** (HTTP sunucusunu kapatın,
kuyruktan iş çekmeyi durdurun), **devam eden işlerinizi bekleyin** ve ancak bundan sonra
`gracefulShutdown` çağırın — `onShutdown` kancası tam olarak bunun içindir.

## Sorgu Metrikleri {#query-metrics}

`@kysera/infra/health` içindeki `getMetrics` gerçek sorgu istatistiklerini toplar — ancak yalnızca sorgu başına süreleri toplayan [`@kysera/debug`](/tr/docs/api/debug) paketindeki `withDebug` ile sarmalanmış bir veritabanından veri alabilir.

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

Örnek `withDebug` ile sarmalanmamışsa `getMetrics` **hata fırlatır** — aksi halde toplanacak bir veri yoktur. Sarmalama koşullu olduğunda (örneğin yalnızca staging ortamında etkinse) `hasDatabaseMetrics(db)` ile kontrol edin.

:::

## Hepsini Bir Araya Getirme {#putting-it-together}

Parçaları birleştiren minimal bir üretim ortamı başlangıç kurulumu:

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

Sağlık kontrolünü bir uç noktada (`/healthz`, `result.status` değerine göre 200/503 döndürecek şekilde) dışa açtığınızda tüm döngüyü tamamlamış olursunuz: orkestratörünüz için canlılık kontrolü, kapasite planlaması için metrikler, geçici hatalar için dayanıklılık ve dağıtımlar sırasında temiz bağlantı kapatma.

## İlgili Kaynaklar {#related}

- [En İyi Uygulamalar](/tr/docs/guides/best-practices) — genel üretim ortamı kalıpları
- [@kysera/infra API Referansı](/tr/docs/api/infra)
- [@kysera/debug API Referansı](/tr/docs/api/debug) — sorgu günlükleme ve profilleme
- [Sorun Giderme](/tr/docs/guides/troubleshooting)
