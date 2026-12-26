---
title: "Produktionsbetrieb"
description: "Health-Checks, Pool-Metriken, Wiederholungsversuche, Circuit Breaker und Graceful Shutdown mit @kysera/infra"
slug: "/de/docs/guides/production"
locale: "de"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Produktionsbetrieb {#production-operations}

`@kysera/infra` bündelt die operativen Bausteine, die ein datenbankgestützter Dienst in der Produktion benötigt: Health-Checks, Metriken für Connection-Pools, Wiederholungsversuche mit Backoff, einen Circuit Breaker sowie Graceful Shutdown. Das Paket hat keine Laufzeitabhängigkeiten von Drittanbietern und funktioniert mit jedem Kysely-Dialekt.

```bash
pnpm add @kysera/infra
```

Alles ist über das Paket-Root verfügbar, und jedes Modul wird zusätzlich als Subpfad für feingranulare Importe bereitgestellt:

| Subpfad                    | Inhalt                                                         |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` wird **nur** über den Subpfad `@kysera/infra/resilience` exportiert, nicht über das Paket-Root. Importieren Sie ihn von dort, wenn Sie `instanceof`-Prüfungen benötigen.

:::

## Health-Checks {#health-checks}

`checkDatabaseHealth` führt eine leichtgewichtige Ping-Abfrage (`SELECT 1`, mit einem Timeout von 5 Sekunden) aus und klassifiziert das Ergebnis nach Latenz: unter 100&nbsp;ms gilt als `healthy`, unter 500&nbsp;ms als `degraded`, alles Langsamere – sowie jeder Fehler – gilt als `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Die Struktur des Ergebnisses:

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

`performHealthCheck` ist eine erweiterte Variante, die ein Optionsobjekt (`HealthCheckOptions`) entgegennimmt: `pool` für Verbindungsmetriken, `verbose` für zusätzliche Diagnosedaten (das Feld `databaseVersion` ist derzeit ein Platzhalter) sowie einen benutzerdefinierten `logger`.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Pool-Metriken {#pool-metrics}

`createMetricsPool` umschließt einen Treiber-Connection-Pool (ohne ihn zu verändern) und fügt eine Methode `getMetrics()` hinzu, die `{ total, active, idle, waiting }` zurückgibt. Übergeben Sie den umschlossenen Pool an die Health-Check-Funktionen, um `poolMetrics` in den Ergebnissen zu erhalten.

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

Die Treibererkennung erfolgt einmalig bei der Erstellung:

- **`pg`** (PostgreSQL) – echte Metriken aus `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** – echte Metriken aus den internen Verbindungslisten; `waiting` ist immer `0` (`mysql2` stellt diesen Wert nicht bereit)
- **`better-sqlite3`** – SQLite verwendet kein Pooling; meldet eine statische einzelne Verbindung (`total: 1`)
- **tarn.js** (der Pool hinter Kyselys `MssqlDialect` und Knex) – echte Metriken aus `numUsed()` / `numFree()` / `numPendingAcquires()`, sofern Sie das Pool-Objekt selbst halten (Kyselys `MssqlDialect` erstellt seinen tarn-Pool intern und legt ihn nicht offen)
- **Alles andere** – statische Platzhalterwerte (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Jedes Ergebnis enthält `detected: boolean` – `true`, wenn die Zahlen von einem erkannten Pool stammen, und `false` bei den Platzhalterwerten. Richten Sie Alarme nur auf echte Sättigung ein, niemals auf Werte mit `detected: false`.

## Kontinuierliches Monitoring {#continuous-monitoring}

`HealthMonitor` führt `checkDatabaseHealth` in einem festen Intervall aus und meldet jedes Ergebnis an einen Callback. Sich überschneidende Prüfungen werden übersprungen (dauert eine Prüfung länger als das Intervall, wird der nächste Tick verworfen statt aufgestapelt).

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

`HealthMonitor` implementiert `Disposable`, sodass er sich mit explizitem Ressourcenmanagement (TypeScript 5.2+) beim Verlassen des Scopes selbst stoppt:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Wiederholungsversuche mit Backoff {#retry-with-backoff}

`withRetry` führt eine Funktion bei vorübergehenden Fehlern mit exponentiellem Backoff und Jitter erneut aus:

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

`RetryOptions` und ihre Standardwerte:

| Option         | Standard           | Bedeutung                                                           |
| -------------- | ------------------ | ------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Gesamtzahl der Versuche (muss mindestens 1 sein)                    |
| `delayMs`      | `1000`             | Anfängliche Verzögerung zwischen Versuchen                          |
| `maxDelayMs`   | `30000`            | Obergrenze für exponentiellen Backoff (muss ≥ `delayMs` sein)       |
| `backoff`      | `true`             | Exponentieller Backoff (`delayMs * 2^attempt`)                      |
| `jitterFactor` | `0.25`             | Variiert jede Verzögerung zufällig um ±25 %, um Thundering-Herd-Effekte zu vermeiden |
| `shouldRetry`  | `isTransientError` | Prädikat, das entscheidet, ob ein Fehler wiederholbar ist           |
| `onRetry`      | —                  | Callback `(attempt, error)` vor jedem Wiederholungsversuch          |

Das Standardprädikat `isTransientError` prüft `code` (und bei MSSQL `number`) des Fehlers gegen bekannte Familien vorübergehender Fehler:

- **Netzwerk**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: Verbindungsfehler-Klasse (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), Serialisierungsfehler `40001`, Deadlock `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: Timeout (`-2`), Deadlock (`1205`), Lock-Timeout (`1222`), Verbindungsfehler (`-1`, `233`, `10054`, `10053`)

Um eine wiederverwendbare Funktion mit Wiederholungslogik zu erstellen, statt Aufrufstellen einzeln zu umschließen, verwenden Sie `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Ganze Transaktionen wiederholen {#retrying-whole-transactions}

`withRetry` führt eine *Funktion* erneut aus; das ist bei Transaktionen falsch,
die ein Serialisierungs-Race verlieren – die fehlgeschlagene Transaktion wird
zurückgerollt, und der Wiederholungsversuch muss eine **neue Transaktion** sein,
die aktuelle Daten neu liest. Verwenden Sie dafür `withTransactionRetry`:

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

Es wiederholt nur echte „Nochmal ausführen“-Fehler (`isSerializationError`): PostgreSQL
`40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (Deadlock-Opfer), SQLite
`SQLITE_BUSY*`. Verbindungsfehler werden bewusst **nicht** wiederholt – eine
Transaktion, die mitten im Commit abbricht, könnte bereits festgeschrieben worden
sein, sodass ein blindes erneutes Ausführen Änderungen doppelt anwenden könnte.
Halten Sie externe Seiteneffekte (E-Mails, Queue-Publishes) aus dem Callback
heraus: Jeder Versuch führt ihn von vorne aus.

## Circuit Breaker {#circuit-breaker}

`CircuitBreaker` schlägt schnell fehl (`fail fast`), sobald eine Fehlerschwelle erreicht ist, anstatt eine bereits ausgefallene Datenbank weiter zu belasten. Zustände: `closed` (normal), `open` (sofortiges Ablehnen), `half-open` (nach Ablauf von `resetTimeMs` wird eine Testanfrage durchgelassen; bei Erfolg schließt der Circuit, bei Fehlschlag öffnet er wieder). Ein Erfolg im Zustand `closed` setzt den Zähler für aufeinanderfolgende Fehler zurück.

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

Das Auslesen ist synchron; Zustandsänderungen sind asynchron (durch einen Mutex geschützt):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Retry und Circuit Breaker lassen sich natürlich kombinieren – platzieren Sie den Retry *innerhalb* des Circuit Breakers, sodass Wiederholungsversuche als ein einzelner geschützter Aufruf zählen:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Graceful Shutdown {#graceful-shutdown}

`gracefulShutdown` führt einen optionalen `onShutdown`-Hook aus und anschließend `db.destroy()` im Wettlauf gegen ein Timeout (Standard: 30 s; bei Überschreitung wird mit einem Timeout-Fehler abgelehnt). `registerShutdownHandlers` verdrahtet dies mit Prozesssignalen:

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

Bei einem Signal schließt es die Datenbank und beendet den Prozess mit Exit-Code 0 (oder 1 bei einem Fehler). Doppelte Signale während des Shutdowns werden ignoriert. In Laufzeitumgebungen ohne Unterstützung für Prozesssignale wird eine Warnung protokolliert und nichts registriert – verwenden Sie dort `createShutdownController` für eine manuelle Steuerung:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` ist aus Symmetriegründen ein einfacher Wrapper um `db.destroy()`.

### Was tatsächlich abgeschlossen wird (und was nicht) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` ergänzt `db.destroy()` lediglich um ein Timeout und einen Hook –
das eigentliche Auslaufen der Verbindungen hängt vom Verhalten des Treibers ab:

- **Laufende Abfragen werden beendet.** `destroy()` des `pg`-Treibers entspricht
  `pool.end()`, was auf ausgeliehene Verbindungen wartet, statt sie abzubrechen
  (durch einen Integrationstest gegen ein laufendes PostgreSQL verifiziert);
  `mysql2` verhält sich genauso.
- **Neue Abfragen werden nicht blockiert.** Alles, was nach Beginn von `destroy()`
  abgesetzt wird, schlägt mit „driver has already been destroyed“ fehl. Ein Shutdown
  ist keine Anfrageschleuse.
- **Das `timeout` lehnt das Promise ab, bricht den Vorgang aber nicht ab.** Nach
  einer Timeout-Ablehnung läuft das zugrunde liegende `destroy()` im Hintergrund
  weiter.

Die Reihenfolge beim Herunterfahren liegt also bei Ihnen: **Stoppen Sie zuerst die Annahme neuer Arbeit** (HTTP-Server schließen,
keine neuen Jobs mehr ziehen), **warten Sie auf Ihre laufenden Aufgaben**, und rufen Sie erst danach
`gracefulShutdown` auf – genau dafür ist der `onShutdown`-Hook gedacht.

## Abfragemetriken {#query-metrics}

`getMetrics` aus `@kysera/infra/health` aggregiert echte Abfragestatistiken – allerdings nur von einer Datenbankinstanz, die mit `withDebug` aus [`@kysera/debug`](/de/docs/api/debug) umschlossen wurde, da dieses Paket die Laufzeiten pro Abfrage erfasst.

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

`getMetrics` **wirft einen Fehler**, wenn die Instanz nicht mit `withDebug` umschlossen wurde – andernfalls gibt es nichts zu aggregieren. Sichern Sie den Aufruf mit `hasDatabaseMetrics(db)` ab, wenn das Wrapping bedingt erfolgt (z. B. nur im Staging aktiviert ist).

:::

## Alles zusammenführen {#putting-it-together}

Ein minimaler Produktions-Bootstrap, der alle Bausteine kombiniert:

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

Stellen Sie den Health-Check über einen Endpunkt bereit (`/healthz` liefert 200/503 basierend auf `result.status`), und der vollständige Kreislauf steht: Liveness-Prüfungen für Ihren Orchestrator, Metriken für die Kapazitätsplanung, Resilienz bei vorübergehenden Störungen sowie ein sauberer Verbindungsabbau bei Deployments.

## Verwandte Themen {#related}

- [Best Practices](/de/docs/guides/best-practices) – allgemeine Muster für den Produktionsbetrieb
- [@kysera/infra API-Referenz](/de/docs/api/infra)
- [@kysera/debug API-Referenz](/de/docs/api/debug) – Query-Logging und Profiling
- [Fehlerbehebung](/de/docs/guides/troubleshooting)
