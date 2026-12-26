---
title: "Operazioni in produzione"
description: "Health check, metriche del pool, retry, circuit breaker e arresto controllato con @kysera/infra"
slug: "/it/docs/guides/production"
locale: "it"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Operazioni in produzione {#production-operations}

`@kysera/infra` raccoglie gli elementi operativi di base di cui un servizio basato su database ha bisogno in produzione: health check, metriche del pool di connessioni, retry con backoff, un circuit breaker e arresto controllato (graceful shutdown). Non ha dipendenze di runtime di terze parti e funziona con qualsiasi dialetto Kysely.

```bash
pnpm add @kysera/infra
```

Tutto è disponibile dalla root del pacchetto e ogni modulo è esposto anche come sottopercorso (subpath) per importazioni più granulari:

| Subpath                    | Contenuto                                                      |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` è esportato **solo** dal sottopercorso `@kysera/infra/resilience`, non dalla root del pacchetto. Importalo da lì quando ti servono controlli con `instanceof`.

:::

## Health check {#health-checks}

`checkDatabaseHealth` esegue una query di ping leggera (`SELECT 1`, con un timeout di 5 secondi) e classifica il risultato in base alla latenza: sotto i 100&nbsp;ms è `healthy`, sotto i 500&nbsp;ms è `degraded`, qualsiasi valore più lento — o qualsiasi errore — è `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

La struttura del risultato:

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

`performHealthCheck` è una variante estesa che accetta un oggetto di opzioni (`HealthCheckOptions`): `pool` per le metriche delle connessioni, `verbose` per includere diagnostica aggiuntiva (il campo `databaseVersion` è attualmente un segnaposto) e un `logger` personalizzato.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Metriche del pool {#pool-metrics}

`createMetricsPool` incapsula un pool di connessioni di un driver (senza mutarlo) e aggiunge un metodo `getMetrics()` che restituisce `{ total, active, idle, waiting }`. Passa il pool incapsulato alle funzioni di health check per ottenere `poolMetrics` nei risultati.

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

Il rilevamento del driver avviene una sola volta, al momento della creazione:

- **`pg`** (PostgreSQL) — metriche reali da `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — metriche reali dagli elenchi interni delle connessioni; `waiting` è sempre `0` (mysql2 non lo espone)
- **`better-sqlite3`** — SQLite non usa pooling; segnala una singola connessione statica (`total: 1`)
- **tarn.js** (il pool dietro `MssqlDialect` di kysely e knex) — metriche reali da `numUsed()` / `numFree()` / `numPendingAcquires()`, se gestisci direttamente l'oggetto pool (`MssqlDialect` di kysely crea internamente il proprio pool tarn e non lo espone)
- **Qualsiasi altro driver** — valori segnaposto statici (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Ogni risultato include `detected: boolean` — `true` quando i numeri provengono da un pool riconosciuto, `false` per i valori segnaposto. Configura gli avvisi sulla saturazione reale, mai sui numeri con `detected: false`.

## Monitoraggio continuo {#continuous-monitoring}

`HealthMonitor` esegue `checkDatabaseHealth` a intervalli regolari e segnala ciascun risultato a una callback. I controlli sovrapposti vengono saltati (se un controllo dura più dell'intervallo, il tick successivo viene scartato invece di accodarsi).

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

`HealthMonitor` implementa `Disposable`, quindi con la gestione esplicita delle risorse (TypeScript 5.2+) si arresta automaticamente all'uscita dall'ambito:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Retry con backoff {#retry-with-backoff}

`withRetry` riesegue una funzione in caso di errori transitori con backoff esponenziale e jitter:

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

Le opzioni `RetryOptions` e i relativi valori predefiniti:

| Opzione        | Predefinito        | Significato                                                            |
| -------------- | ------------------ | ---------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Tentativi totali (deve essere almeno 1)                                |
| `delayMs`      | `1000`             | Ritardo iniziale tra i tentativi                                       |
| `maxDelayMs`   | `30000`            | Limite massimo per il backoff esponenziale (deve essere ≥ `delayMs`)   |
| `backoff`      | `true`             | Backoff esponenziale (`delayMs * 2^attempt`)                           |
| `jitterFactor` | `0.25`             | Varia casualmente ogni ritardo di ±25% per evitare l'effetto thundering herd |
| `shouldRetry`  | `isTransientError` | Predicato che decide se un errore è ritentabile                        |
| `onRetry`      | —                  | Callback `(attempt, error)` eseguita prima di ogni nuovo tentativo     |

Il predicato predefinito, `isTransientError`, verifica il `code` dell'errore (e `number`, per MSSQL) rispetto alle famiglie di errori transitori note:

- **Rete**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: classe di errori di connessione (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), errore di serializzazione `40001`, deadlock `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: timeout (`-2`), deadlock (`1205`), lock timeout (`1222`), errori di connessione (`-1`, `233`, `10054`, `10053`)

Per creare una funzione con retry riutilizzabile anziché incapsulare i punti di chiamata, usa `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Retry di intere transazioni {#retrying-whole-transactions}

`withRetry` riesegue una *funzione*; questo è sbagliato per le transazioni che perdono una gara di serializzazione — la transazione fallita viene annullata (rollback) e il retry deve avviare una **nuova transazione** che rilegga i dati correnti. Usa `withTransactionRetry` per questo scopo:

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

Ritenta solo gli autentici errori "riesegui" (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (vittima di deadlock), SQLite `SQLITE_BUSY*`. Gli errori di connessione non vengono deliberatamente ritentati — una transazione interrotta durante il commit potrebbe comunque essere andata a buon fine, quindi rieseguirla alla cieca potrebbe applicare l'operazione due volte. Tieni gli effetti collaterali esterni (email, pubblicazioni su code) fuori dalla callback: ogni tentativo la riesegue dall'inizio.

## Circuit Breaker {#circuit-breaker}

`CircuitBreaker` fallisce rapidamente una volta raggiunta una soglia di errori, invece di sovraccaricare un database già irraggiungibile. Stati: `closed` (normale), `open` (rifiuto immediato), `half-open` (dopo `resetTimeMs`, viene lasciata passare una richiesta di prova; il successo chiude il circuito, il fallimento lo riapre). Un successo nello stato `closed` azzera il contatore dei fallimenti consecutivi.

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

L'ispezione è sincrona; la mutazione dello stato è asincrona (protetta da mutex):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Retry e circuit breaker si compongono in modo naturale — esegui il retry *all'interno* del breaker in modo che i tentativi contino come una singola chiamata protetta:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Arresto controllato (Graceful Shutdown) {#graceful-shutdown}

`gracefulShutdown` esegue un hook opzionale `onShutdown`, quindi `db.destroy()`, competendo contro un timeout (predefinito 30 s; se superato, viene rigettato con un errore di timeout). `registerShutdownHandlers` collega questo comportamento ai segnali di processo:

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

Alla ricezione di un segnale chiude il database ed esce con codice 0 (o 1 in caso di errore). I segnali duplicati durante lo shutdown vengono ignorati. Nei runtime senza supporto ai segnali di processo registra un avviso e non registra alcun handler — usa `createShutdownController` per il controllo manuale in questi casi:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` è un semplice wrapper di `db.destroy()` fornito per simmetria.

### Cosa viene effettivamente drenato (e cosa no) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` aggiunge un timeout e un hook attorno a `db.destroy()` — il drenaggio vero e proprio dipende dal comportamento del driver:

- **Le query in corso terminano.** Il metodo `destroy()` del driver `pg` chiama `pool.end()`, che attende le connessioni estratte invece di terminarle forzatamente (verificato con un test di integrazione su PostgreSQL reale); `mysql2` si comporta allo stesso modo.
- **Le nuove query non vengono bloccate.** Qualsiasi query inviata dopo l'avvio di `destroy()` fallisce con "driver has already been destroyed". Lo shutdown non è un filtro per le richieste.
- **Il `timeout` rigetta la Promise, ma non annulla l'operazione.** Dopo il rigetto per timeout, il `destroy()` sottostante continua in background.

Quindi l'ordine di drenaggio spetta a te: **ferma prima l'ingresso** (chiudi il server HTTP, smetti di prelevare job), **attendi il lavoro in corso**, e solo allora chiama `gracefulShutdown` — esattamente ciò per cui è pensato l'hook `onShutdown`.

## Metriche delle query {#query-metrics}

`getMetrics` da `@kysera/infra/health` aggrega statistiche reali sulle query — ma solo da un database incapsulato con `withDebug` di [`@kysera/debug`](/it/docs/api/debug), che è il modulo che raccoglie i tempi di ogni singola query.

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

`getMetrics` **lancia un'eccezione** se l'istanza non è stata incapsulata con `withDebug` — altrimenti non c'è nulla da aggregare. Proteggi la chiamata con `hasDatabaseMetrics(db)` quando l'incapsulamento è condizionale (ad es. abilitato solo in staging).

:::

## Mettere tutto insieme {#putting-it-together}

Un bootstrap minimo per la produzione che combina tutti i componenti:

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

Esponi l'health check su un endpoint (`/healthz` che restituisce 200/503 in base a `result.status`) e avrai il ciclo completo: liveness per il tuo orchestratore, metriche per la pianificazione della capacità, resilienza per i guasti transitori e chiusura pulita delle connessioni durante i deploy.

## Risorse correlate {#related}

- [Best practice](/it/docs/guides/best-practices) — pattern generali per la produzione
- [Riferimento API @kysera/infra](/it/docs/api/infra)
- [Riferimento API @kysera/debug](/it/docs/api/debug) — logging e profilazione delle query
- [Risoluzione dei problemi](/it/docs/guides/troubleshooting)
