---
title: "Operacje produkcyjne"
description: "Kontrole stanu, metryki puli, ponawianie prób, wyłączniki awaryjne i kontrolowane zamykanie z @kysera/infra"
slug: "/pl/docs/guides/production"
locale: "pl"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Operacje produkcyjne {#production-operations}

Pakiet `@kysera/infra` dostarcza operacyjne elementy składowe, których usługa oparta na bazie danych potrzebuje w środowisku produkcyjnym: kontrole stanu (health checks), metryki puli połączeń, ponawianie prób z opóźnieniem, wyłącznik awaryjny (circuit breaker) oraz kontrolowane zamykanie (graceful shutdown). Nie ma żadnych zewnętrznych zależności uruchomieniowych i działa z dowolnym dialektem Kysely.

```bash
pnpm add @kysera/infra
```

Wszystko jest dostępne z głównego poziomu pakietu, a każdy moduł jest również udostępniany jako podścieżka dla bardziej szczegółowych importów:

| Podścieżka                 | Zawartość                                                      |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` jest eksportowany **wyłącznie** z podścieżki `@kysera/infra/resilience`, a nie z głównego poziomu pakietu. Importuj go stamtąd, gdy potrzebujesz sprawdzeń `instanceof`.

:::

## Kontrole stanu {#health-checks}

`checkDatabaseHealth` wykonuje lekkie zapytanie ping (`SELECT 1` z 5-sekundowym limitem czasu) i klasyfikuje wynik według opóźnienia: poniżej 100&nbsp;ms to `healthy`, poniżej 500&nbsp;ms to `degraded`, a wszystko wolniejsze — lub jakikolwiek błąd — to `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Kształt wyniku:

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

`performHealthCheck` to rozszerzony wariant przyjmujący obiekt opcji (`HealthCheckOptions`): `pool` dla metryk połączeń, `verbose` do dołączenia dodatkowej diagnostyki (pole `databaseVersion` jest obecnie symbolem zastępczym) oraz niestandardowy `logger`.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Metryki puli {#pool-metrics}

`createMetricsPool` opakowuje pulę połączeń sterownika (bez jej mutowania) i dodaje metodę `getMetrics()` zwracającą `{ total, active, idle, waiting }`. Przekaż opakowaną pulę do funkcji kontroli stanu, aby uzyskać `poolMetrics` w wynikach.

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

Wykrywanie sterownika odbywa się raz, w momencie tworzenia:

- **`pg`** (PostgreSQL) — rzeczywiste metryki z `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — rzeczywiste metryki z wewnętrznych list połączeń; `waiting` wynosi zawsze `0` (mysql2 tego nie udostępnia)
- **`better-sqlite3`** — SQLite nie używa puli połączeń; raportuje statyczne pojedyncze połączenie (`total: 1`)
- **tarn.js** (pula stojąca za `MssqlDialect` w kysely oraz knex) — rzeczywiste metryki z `numUsed()` / `numFree()` / `numPendingAcquires()`, jeśli samodzielnie przechowujesz obiekt puli (`MssqlDialect` w kysely buduje swoją pulę tarn wewnętrznie i jej nie udostępnia)
- **Wszystko inne** — statyczne wartości zastępcze (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Każdy wynik zawiera `detected: boolean` — `true`, gdy liczby pochodzą z rozpoznanej puli, oraz `false` dla wartości zastępczych. Alerty konfiguruj na podstawie rzeczywistego wysycenia, nigdy na podstawie liczb z `detected: false`.

## Ciągłe monitorowanie {#continuous-monitoring}

`HealthMonitor` uruchamia `checkDatabaseHealth` cyklicznie i przekazuje każdy wynik do funkcji zwrotnej. Nakładające się kontrole są pomijane (jeśli kontrola trwa dłużej niż interwał, kolejny cykl jest odrzucany zamiast kolejkowania).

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

`HealthMonitor` implementuje `Disposable`, więc przy jawnym zarządzaniu zasobami (TypeScript 5.2+) zatrzymuje się automatycznie po opuszczeniu zakresu:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Ponawianie prób z opóźnieniem {#retry-with-backoff}

`withRetry` ponownie wykonuje funkcję przy przejściowych błędach, stosując wykładnicze opóźnienie (exponential backoff) oraz losowy rozrzut (jitter):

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

`RetryOptions` i ich wartości domyślne:

| Opcja          | Wartość domyślna   | Znaczenie                                                                 |
| -------------- | ------------------ | ------------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Łączna liczba prób (musi wynosić co najmniej 1)                           |
| `delayMs`      | `1000`             | Początkowe opóźnienie między próbami                                      |
| `maxDelayMs`   | `30000`            | Górny limit wykładniczego opóźnienia (musi być ≥ `delayMs`)               |
| `backoff`      | `true`             | Wykładnicze opóźnienie (`delayMs * 2^attempt`)                            |
| `jitterFactor` | `0.25`             | Losowo zmienia każde opóźnienie o ±25%, aby uniknąć efektu stada (thundering herd) |
| `shouldRetry`  | `isTransientError` | Predykat decydujący, czy błąd kwalifikuje się do ponowienia               |
| `onRetry`      | —                  | Funkcja zwrotna `(attempt, error)` wywoływana przed każdym ponowieniem    |

Domyślny predykat `isTransientError` sprawdza pole `code` błędu (oraz `number` dla MSSQL) pod kątem znanych rodzin błędów przejściowych:

- **Sieć**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: klasa błędów połączenia (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), błąd serializacji `40001`, zakleszczenie (deadlock) `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: przekroczenie czasu (`-2`), zakleszczenie (`1205`), limit czasu blokady (`1222`), błędy połączenia (`-1`, `233`, `10054`, `10053`)

Aby utworzyć funkcję wielokrotnego użytku z mechanizmem ponawiania zamiast opakowywać miejsca wywołania, użyj `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Ponawianie całych transakcji {#retrying-whole-transactions}

`withRetry` ponownie uruchamia *funkcję*; jest to nieodpowiednie dla transakcji, które przegrały wyścig serializacji — nieudana transakcja jest wycofywana, a ponowienie musi być **nową transakcją**, która ponownie odczyta bieżące dane. Użyj do tego `withTransactionRetry`:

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

Ponawia ona wyłącznie rzeczywiste błędy typu „uruchom mnie ponownie” (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (ofiara zakleszczenia), SQLite `SQLITE_BUSY*`. Błędy połączenia celowo **nie** są ponawiane — transakcja przerwana w trakcie zatwierdzania mogła już zostać zatwierdzona, więc bezwarunkowe jej ponowienie mogłoby zastosować zmiany dwukrotnie. Zewnętrzne efekty uboczne (wysyłka e-maili, publikowanie do kolejek) trzymaj poza funkcją zwrotną: każda próba wykonuje ją od początku.

## Wyłącznik awaryjny (Circuit Breaker) {#circuit-breaker}

`CircuitBreaker` kończy działanie natychmiastowym błędem (fail fast) po osiągnięciu progu awarii, zamiast obciążać bazę danych, która już nie działa. Stany: `closed` (normalny), `open` (natychmiastowe odrzucanie), `half-open` (po upływie `resetTimeMs` przepuszczane jest jedno żądanie próbne; sukces zamyka obwód, porażka ponownie go otwiera). Sukces w stanie zamkniętym zeruje licznik kolejnych błędów.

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

Inspekcja jest synchroniczna; zmiana stanu jest asynchroniczna (chroniona muteksem):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Ponawianie i wyłącznik awaryjny łączą się naturalnie — ponawianie umieść *wewnątrz* wyłącznika, aby ponowne próby liczyły się jako jedno chronione wywołanie:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Kontrolowane zamykanie {#graceful-shutdown}

`gracefulShutdown` uruchamia opcjonalny hak `onShutdown`, a następnie `db.destroy()`, ścigając się z limitem czasu (domyślnie 30 s; przekroczenie powoduje odrzucenie z błędem limitu czasu). `registerShutdownHandlers` podpina to do sygnałów procesu:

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

Po otrzymaniu sygnału zamyka bazę danych i kończy proces z kodem 0 (lub 1 w razie błędu). Zduplikowane sygnały podczas zamykania są ignorowane. W środowiskach uruchomieniowych bez obsługi sygnałów procesu rejestruje ostrzeżenie i niczego nie rejestruje — w takim przypadku użyj `createShutdownController` do ręcznego sterowania:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` to proste opakowanie `db.destroy()` dodane dla symetrii.

### Co faktycznie zostaje opróżnione (a co nie) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` dodaje limit czasu oraz hak wokół `db.destroy()` — samo opróżnianie (draining) zależy od zachowania sterownika:

- **Zapytania w trakcie realizacji kończą się.** Metoda `destroy()` sterownika `pg` to `pool.end()`, która czeka na pobrane połączenia zamiast je przerywać (potwierdzone testem integracyjnym na działającym PostgreSQL); `mysql2` zachowuje się tak samo.
- **Nowe zapytania nie są blokowane.** Wszystko wysłane po rozpoczęciu niszczenia kończy się błędem „driver has already been destroyed”. Zamykanie nie jest bramką żądań.
- **`timeout` odrzuca obietnicę, ale nie anuluje operacji.** Po odrzuceniu z powodu przekroczenia czasu bazowe `destroy()` nadal działa w tle.

Kolejność opróżniania zależy więc od Ciebie: **najpierw wstrzymaj napływ nowych zadań** (zamknij serwer HTTP, przestań pobierać zadania z kolejki), **poczekaj na zakończenie prac w toku**, i dopiero wtedy wywołaj `gracefulShutdown` — dokładnie do tego służy hak `onShutdown`.

## Metryki zapytań {#query-metrics}

`getMetrics` z `@kysera/infra/health` agreguje rzeczywiste statystyki zapytań — ale wyłącznie z bazy danych opakowanej przez `withDebug` z [`@kysera/debug`](/pl/docs/api/debug), który zbiera czasy wykonania poszczególnych zapytań.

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

`getMetrics` **rzuca wyjątek**, jeśli instancja nie była opakowana za pomocą `withDebug` — w przeciwnym razie nie ma czego agregować. Zabezpiecz wywołanie przez `hasDatabaseMetrics(db)`, gdy opakowywanie jest warunkowe (np. włączane tylko na środowisku testowym).

:::

## Połączenie wszystkiego w całość {#putting-it-together}

Minimalna konfiguracja startowa dla produkcji łącząca opisane elementy:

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

Wystaw kontrolę stanu na punkcie końcowym (`/healthz` zwracającym 200/503 na podstawie `result.status`), a zyskasz pełną pętlę: sondę żywotności dla orkiestratora, metryki do planowania pojemności, odporność na błędy przejściowe oraz czyste zamykanie połączeń podczas wdrożeń.

## Powiązane {#related}

- [Dobre praktyki](/pl/docs/guides/best-practices) — ogólne wzorce produkcyjne
- [Dokumentacja API @kysera/infra](/pl/docs/api/infra)
- [Dokumentacja API @kysera/debug](/pl/docs/api/debug) — logowanie i profilowanie zapytań
- [Rozwiązywanie problemów](/pl/docs/guides/troubleshooting)
