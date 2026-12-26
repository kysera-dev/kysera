---
title: "@kysera/infra"
description: "Referencia de API de utilidades de infraestructura"
slug: "/es/docs/api/infra"
locale: "es"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Utilidades de infraestructura para Kysera: monitoreo de salud, patrones de resiliencia y cierre ordenado.

## Instalación {#installation}

```bash
npm install @kysera/infra kysely
```

## Descripción general {#overview}

**Dependencias:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo de paquete"}
Este es un **paquete de utilidades** que proporciona funcionalidades de infraestructura y resiliencia. No forma parte del patrón Repository/DAL: funciona directamente con instancias de Kysely.
:::

## Exportaciones del módulo {#module-exports}

Todo está disponible desde la raíz del paquete, además de cuatro subrutas de exportación para importaciones específicas:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` se exporta **únicamente** desde la subruta `@kysera/infra/resilience`, no desde la raíz del paquete.
:::

## Características principales {#key-features}

- **Monitoreo de salud** - Comprobaciones de conectividad con la base de datos y seguimiento de latencia
- **Lógica de reintentos** - Reintentos automáticos con retroceso exponencial
- **Reintento de transacciones** - Vuelve a ejecutar transacciones completas ante fallos de serialización y deadlocks
- **Circuit Breaker** - Evita fallos en cascada
- **Cierre ordenado** - Finalización limpia de las conexiones a la base de datos
- **Métricas del pool** - Monitoreo del pool de conexiones (`pg`, `mysql2`, `better-sqlite3`, tarn; otros pools devuelven marcadores estáticos con `detected: false`)

## Inicio rápido {#quick-start}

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

## Monitoreo de salud {#health-monitoring}

### Verificación de salud básica {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Niveles de estado de salud:**

- `healthy` - Latencia < 100ms
- `degraded` - Latencia 100-500ms
- `unhealthy` - Latencia > 500ms o fallo de conexión

### Con métricas del pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Verificación de salud extendida {#extended-health-check}

`performHealthCheck` envuelve `checkDatabaseHealth` con un objeto de opciones y un modo detallado:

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

### Monitoreo continuo {#continuous-monitoring}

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

`HealthMonitor` implementa `Disposable`, por lo que funciona con gestión explícita de recursos (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Métricas de la base de datos {#database-metrics}

`getMetrics` agrega estadísticas reales de consultas a partir de una base de datos envuelta con `withDebug()` de `@kysera/debug`:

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
`getMetrics` funciona **únicamente** en una base de datos envuelta con `withDebug`; de lo contrario, lanza un error. Usa el type guard `hasDatabaseMetrics(db)` para comprobar si una instancia de base de datos registra métricas.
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

## Patrones de resiliencia {#resilience-patterns}

### Reintentos con retroceso exponencial {#retry-with-exponential-backoff}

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

**Errores transitorios reconocidos:**

- Red: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Envoltorio de reintento reutilizable {#reusable-retry-wrapper}

`createRetryWrapper` envuelve una función una sola vez para que cada llamada se reintente con las mismas opciones:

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

### Reintento de transacciones (fallos de serialización y deadlocks) {#transaction-retry-serialization-failures--deadlocks}

Bajo aislamiento `SERIALIZABLE`/`REPEATABLE READ` —o cuando dos transacciones
entran en deadlock—, la base de datos aborta una de ellas y espera que la
**aplicación** la vuelva a ejecutar. `withTransactionRetry` vuelve a ejecutar
todo el callback en una **transacción nueva** en cada intento, de modo que los
intentos abortados no dejan escrituras parciales y los reintentos ven datos actuales:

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

**Códigos de error reintentados** (mediante el valor predeterminado `shouldRetry: isSerializationError`):

| Dialecto | Códigos |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | número de error 1205 (víctima de deadlock) |
| SQLite | `SQLITE_BUSY` (incluidas las variantes `SQLITE_BUSY_*`) |

Se recorre la cadena `cause` de los errores envueltos (hasta 5 niveles).
`isSerializationError` es deliberadamente **más estricto** que `isTransientError`:
se excluyen las caídas de conexión porque una transacción interrumpida a mitad
del commit podría haberse confirmado ya; volver a ejecutarla no es seguro de forma automática.

Kysely 0.29.10 puede marcar un error del controlador como ya confirmado. Tanto
`withRetry` como `withTransactionRetry` propagan ese error sin realizar otro
intento, incluso cuando un envoltorio incluye un código reintentable o un
`shouldRetry` personalizado devuelve true. Mantén la excepción original en `cause`
al envolver errores. La verificación revisa tanto `cause` como `AggregateError.errors`.
Un grafo de errores ilegible, cíclico o que supere las 32 entradas también
bloquea los reintentos. Si se desconoce el resultado del commit, reconcilia el
resultado antes de enviar otra escritura.

Los valores predeterminados difieren de `withRetry` en lo que importa para los conflictos:
`delayMs: 100`, `maxDelayMs: 2000` (aún con retroceso exponencial + jitter),
`maxAttempts: 3`.

Dos reglas para el callback:

1. **Debe ser seguro volver a ejecutarlo.** Mantén los efectos secundarios externos
   (publicaciones en colas, llamadas HTTP) fuera del callback o hazlos idempotentes.
2. **Establece el aislamiento dentro del callback si lo necesitas**: ejecuta
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (o `REPEATABLE READ`) como
   primera sentencia; cada reintento lo vuelve a aplicar porque cada intento es
   una transacción completamente nueva.

Funciona tanto con `Kysely<DB>` como con `KyseraExecutor<DB>`: solo llama a
`db.transaction().execute(fn)`, por lo que un ejecutor envuelto con plugins
mantiene sus plugins activos dentro de cada intento.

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

**Estados del circuito:**

- `closed` - Funcionamiento normal
- `open` - Demasiados fallos, las peticiones fallan de inmediato
- `half-open` - Probando la recuperación, permite una petición

**Contrato de concurrencia:**
- `execute()`, `reset()` y `forceOpen()` serializan las transiciones de estado mediante un mutex interno; por eso son asíncronos
- `getState()`, `isOpen()` y `isClosed()` son lecturas instantáneas síncronas (JavaScript es monohilo, por lo que las lecturas son atómicas y no necesitan mutex)
- Seguro para usar entre múltiples peticiones concurrentes

**CircuitBreakerError:**

`execute()` rechaza la promesa con `CircuitBreakerError` cuando el circuito está abierto (`'Circuit breaker is open'`) o mientras ya hay una petición de prueba en curso en estado half-open (`'Circuit breaker is testing recovery'`). Extiende `DatabaseError` de `@kysera/core` y se exporta únicamente desde la subruta `@kysera/infra/resilience`.

### Resiliencia combinada {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Métricas del pool de conexiones {#connection-pool-metrics}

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

El tipo de pool se detecta una vez al crearse. Pools reconocidos: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` y **tarn.js** (el pool que usan `MssqlDialect` de kysely y knex; se detecta mediante sus contadores públicos `numUsed()`/`numFree()`/`numPendingAcquires()`; tarn tiene `destroy()` en lugar de `end()`, así que hazle cast a `DatabasePool` al pasarlo).

Cada resultado incluye una bandera `detected` para que los paneles de control distingan valores reales de marcadores ficticios:

- Pools reconocidos → contadores reales con `detected: true`
- Cualquier otro tipo de pool → marcadores estáticos `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }`: trátalos como «desconocido», no como utilización real

Nota para MSSQL: `MssqlDialect` de kysely construye su pool de tarn internamente y no lo expone, por lo que en una configuración típica de kysely con MSSQL no hay un objeto pool que pasar a `createMetricsPool`; solo obtienes métricas de tarn cuando construyes o conservas tú mismo el pool de tarn.

## Cierre ordenado {#graceful-shutdown}

### Manejadores automáticos de señales {#automatic-signal-handlers}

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

### Cierre manual {#manual-shutdown}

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

### Controlador de cierre {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Semántica de drenado {#drain-semantics}

Qué hace realmente `gracefulShutdown`: ejecuta tu hook `onShutdown` y luego llama a
`db.destroy()`, compitiendo todo el proceso contra `timeout`. Por tanto, el
comportamiento de drenado proviene del `destroy` del **controlador**, no de Kysera:

- **Consultas en curso: drenadas, no terminadas abruptamente.** Con el controlador `pg`,
  `destroy()` es `pool.end()`, que espera a que se devuelvan las conexiones
  prestadas: una consulta que ya está en ejecución termina con normalidad y el
  cierre se resuelve cuando finaliza (verificado mediante una prueba de integración
  contra PostgreSQL en vivo). `pool.end()` de `mysql2` se comporta igual.
- **Trabajo nuevo: NO bloqueado.** Nada impide que otro código emita consultas
  mientras el cierre está en progreso; las consultas que pierden la ventana
  fallan con «driver has already been destroyed». `isShuttingDown()` en el
  controlador es una bandera que puedes comprobar, no una compuerta de bloqueo.
- **Al expirar el tiempo límite: rechazado, no cancelado.** Si el drenado tarda más
  que `timeout`, `gracefulShutdown` rechaza la promesa, pero `db.destroy()` sigue
  ejecutándose en segundo plano (una carrera de promesas no puede cancelarlo).

El patrón para un drenado limpio es: **detener la entrada → esperar el trabajo en curso → cerrar el pool**:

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

## Referencia de API {#api-reference}

### Tipos de salud {#health-types}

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

Consulta [Métricas de la base de datos](#database-metrics) para ver `GetMetricsOptions`, `MetricsResult` y el type guard `hasDatabaseMetrics`.

### Tipos de resiliencia {#resilience-types}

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

### Clase CircuitBreaker {#circuitbreaker-class}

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

### Tipos de pool {#pool-types}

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

### Tipos de cierre {#shutdown-types}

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

## Mejores prácticas {#best-practices}

1. **Usa siempre monitoreo de salud en producción**
2. **Combina reintentos y circuit breaker** para lograr la máxima resiliencia
3. **Configura tiempos de espera adecuados** acordes con tu SLA
4. **Monitorea las métricas del pool** para detectar el agotamiento de conexiones
5. **Registra los manejadores de cierre desde el principio** para evitar fugas
