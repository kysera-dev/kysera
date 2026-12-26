---
title: "Operaciones en producción"
description: "Comprobaciones de estado, métricas del pool, reintentos, circuit breakers y cierre ordenado con @kysera/infra"
slug: "/es/docs/guides/production"
locale: "es"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Operaciones en producción {#production-operations}

`@kysera/infra` empaqueta los componentes operativos que un servicio respaldado por una base de datos necesita en producción: comprobaciones de estado, métricas del pool de conexiones, reintentos con backoff, un circuit breaker y cierre ordenado. No tiene dependencias de ejecución de terceros y funciona con cualquier dialecto de Kysely.

```bash
pnpm add @kysera/infra
```

Todo está disponible desde la raíz del paquete, y cada módulo también se expone como una subruta para importaciones más granulares:

| Subruta                    | Contenido                                                      |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` se exporta **únicamente** desde la subruta `@kysera/infra/resilience`, no desde la raíz del paquete. Impórtalo desde allí cuando necesites realizar comprobaciones con `instanceof`.

:::

## Comprobaciones de estado {#health-checks}

`checkDatabaseHealth` ejecuta una consulta ping ligera (`SELECT 1`, con un tiempo de espera de 5 segundos) y clasifica el resultado según la latencia: menos de 100&nbsp;ms es `healthy`, menos de 500&nbsp;ms es `degraded`, y cualquier tiempo mayor —o cualquier error— es `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

La estructura del resultado:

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

`performHealthCheck` es una variante extendida que recibe un objeto de opciones (`HealthCheckOptions`): `pool` para métricas de conexión, `verbose` para incluir diagnósticos adicionales (el campo `databaseVersion` es actualmente un marcador de posición) y un `logger` personalizado.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Métricas del pool {#pool-metrics}

`createMetricsPool` envuelve un pool de conexiones del driver (sin mutarlo) y añade un método `getMetrics()` que devuelve `{ total, active, idle, waiting }`. Pasa el pool envuelto a las funciones de comprobación de estado para obtener `poolMetrics` en los resultados.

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

La detección del driver ocurre una sola vez, en el momento de la creación:

- **`pg`** (PostgreSQL) — métricas reales a partir de `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — métricas reales a partir de las listas internas de conexiones; `waiting` es siempre `0` (mysql2 no lo expone)
- **`better-sqlite3`** — SQLite no tiene pool; informa una única conexión estática (`total: 1`)
- **tarn.js** (el pool detrás de `MssqlDialect` de Kysely y knex) — métricas reales a partir de `numUsed()` / `numFree()` / `numPendingAcquires()`, si conservas el objeto del pool tú mismo (`MssqlDialect` de Kysely construye su pool tarn internamente y no lo expone)
- **Cualquier otro** — valores estáticos de marcador de posición (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Cada resultado incluye `detected: boolean` — `true` cuando los números provienen de un pool reconocido, `false` para los valores de marcador de posición. Configura alertas sobre la saturación real, nunca sobre números con `detected: false`.

## Monitoreo continuo {#continuous-monitoring}

`HealthMonitor` ejecuta `checkDatabaseHealth` en un intervalo e informa cada resultado a un callback. Las comprobaciones superpuestas se omiten (si una comprobación dura más que el intervalo, el siguiente ciclo se descarta en lugar de acumularse).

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

`HealthMonitor` implementa `Disposable`, por lo que con la gestión explícita de recursos (TypeScript 5.2+) se detiene automáticamente al salir del ámbito:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Reintentos con backoff {#retry-with-backoff}

`withRetry` vuelve a ejecutar una función ante fallos transitorios con backoff exponencial y jitter:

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

`RetryOptions` y sus valores predeterminados:

| Opción         | Predeterminado     | Significado                                                                |
| -------------- | ------------------ | -------------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Total de intentos (debe ser al menos 1)                                    |
| `delayMs`      | `1000`             | Espera inicial entre intentos                                              |
| `maxDelayMs`   | `30000`            | Límite máximo para el backoff exponencial (debe ser ≥ `delayMs`)           |
| `backoff`      | `true`             | Backoff exponencial (`delayMs * 2^attempt`)                                |
| `jitterFactor` | `0.25`             | Aleatoriza cada espera en ±25% para evitar el efecto avalancha             |
| `shouldRetry`  | `isTransientError` | Predicado que decide si un error es reintentable                           |
| `onRetry`      | —                  | Callback `(attempt, error)` antes de cada reintento                        |

El predicado predeterminado, `isTransientError`, comprueba el `code` del error (y `number`, para MSSQL) frente a familias de errores transitorios conocidas:

- **Red**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: clase de fallo de conexión (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), fallo de serialización `40001`, interbloqueo (deadlock) `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: tiempo de espera agotado (`-2`), interbloqueo (`1205`), tiempo de espera de bloqueo (`1222`), errores de conexión (`-1`, `233`, `10054`, `10053`)

Para crear una función reutilizable con reintentos en lugar de envolver cada punto de llamada, usa `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Reintento de transacciones completas {#retrying-whole-transactions}

`withRetry` vuelve a ejecutar una *función*; esto es incorrecto para transacciones que pierden una carrera de serialización: la transacción fallida se revierte y el reintento debe ser una **nueva transacción** que vuelva a leer los datos actuales. Usa `withTransactionRetry` para ello:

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

Solo reintenta errores genuinos de «vuelve a ejecutarme» (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (víctima de interbloqueo), SQLite `SQLITE_BUSY*`. Los errores de conexión **no** se reintentan deliberadamente: una transacción que falló a mitad del commit puede haberse confirmado, por lo que volver a ejecutarla a ciegas podría aplicarla dos veces. Mantén los efectos secundarios externos (correos electrónicos, publicaciones en colas) fuera del callback: cada intento lo vuelve a ejecutar desde el principio.

## Circuit Breaker {#circuit-breaker}

`CircuitBreaker` falla rápido una vez alcanzado un umbral de fallos, en lugar de seguir saturando una base de datos que ya está caída. Estados: `closed` (normal), `open` (rechaza inmediatamente), `half-open` (después de `resetTimeMs`, permite pasar una solicitud de prueba; el éxito cierra el circuito, el fallo lo vuelve a abrir). Un éxito en estado `closed` reinicia el contador de fallos consecutivos.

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

La inspección es síncrona; la mutación de estado es asíncrona (protegida por mutex):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

El reintento y el circuit breaker se combinan de forma natural: reintenta *dentro* del breaker para que los reintentos cuenten como una única llamada protegida:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Cierre ordenado {#graceful-shutdown}

`gracefulShutdown` ejecuta un hook opcional `onShutdown` y luego `db.destroy()`, compitiendo contra un tiempo de espera límite (30 s por defecto; rechaza con un error de tiempo de espera si se excede). `registerShutdownHandlers` conecta esto a las señales del proceso:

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

Ante una señal, cierra la base de datos y sale con código 0 (o 1 si falla). Las señales duplicadas durante el cierre se ignoran. En entornos de ejecución sin soporte para señales de proceso registra una advertencia y no registra nada; usa `createShutdownController` para tener control manual allí:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` es un envoltorio simple de `db.destroy()` por simetría.

### Qué se drena realmente (y qué no) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` añade un tiempo de espera y un hook alrededor de `db.destroy()`; el drenado en sí depende del comportamiento del driver:

- **Las consultas en curso finalizan.** El método `destroy()` del driver `pg` es `pool.end()`, que espera a las conexiones prestadas en lugar de terminarlas abruptamente (verificado mediante una prueba de integración contra PostgreSQL en vivo); `mysql2` se comporta igual.
- **Las nuevas consultas no se bloquean.** Cualquier consulta emitida después de que comience `destroy` falla con «driver has already been destroyed». El cierre no es una compuerta de solicitudes.
- **El `timeout` rechaza, no cancela.** Tras un rechazo por tiempo de espera, el `destroy()` subyacente continúa en segundo plano.

Por lo tanto, el orden de drenado depende de ti: **detén primero la entrada de tráfico** (cierra el servidor HTTP, deja de extraer trabajos), **espera a que termine el trabajo en curso** y solo entonces llama a `gracefulShutdown`, que es exactamente para lo que sirve el hook `onShutdown`.

## Métricas de consultas {#query-metrics}

`getMetrics` de `@kysera/infra/health` agrega estadísticas reales de consultas, pero únicamente de una base de datos envuelta con `withDebug` de [`@kysera/debug`](/es/docs/api/debug), que es el que recopila los tiempos por consulta.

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

`getMetrics` **lanza una excepción** si la instancia no fue envuelta con `withDebug`; de lo contrario no hay nada que agregar. Protégelo con `hasDatabaseMetrics(db)` cuando el envoltorio sea condicional (por ejemplo, habilitado solo en staging).

:::

## Uniendo todas las piezas {#putting-it-together}

Un arranque mínimo de producción que combina las distintas piezas:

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

Expón la comprobación de estado en un endpoint (`/healthz` devolviendo 200/503 según `result.status`) y tendrás el ciclo completo: liveness para tu orquestador, métricas para planificación de capacidad, resiliencia ante fallos transitorios y cierre limpio de conexiones en los despliegues.

## Relacionado {#related}

- [Buenas prácticas](/es/docs/guides/best-practices) — patrones generales de producción
- [Referencia de la API de @kysera/infra](/es/docs/api/infra)
- [Referencia de la API de @kysera/debug](/es/docs/api/debug) — registro y perfilado de consultas
- [Solución de problemas](/es/docs/guides/troubleshooting)
