---
title: "@kysera/infra"
description: "Referência da API de utilitários de infraestrutura"
slug: "/pt-br/docs/api/infra"
locale: "pt-br"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Utilitários de infraestrutura para o Kysera — monitoramento de saúde, padrões de resiliência e encerramento gracioso.

## Instalação {#installation}

```bash
npm install @kysera/infra kysely
```

## Visão geral {#overview}

**Dependências:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo de pacote"}
Este é um **pacote utilitário** que fornece recursos de infraestrutura e resiliência. Ele não faz parte do padrão Repository/DAL — ele funciona diretamente com instâncias do Kysely.
:::

## Exportações de módulos {#module-exports}

Tudo está disponível a partir da raiz do pacote, além de quatro exportações de subcaminho para importações direcionadas:

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` é exportado **apenas** do subcaminho `@kysera/infra/resilience`, não da raiz do pacote.
:::

## Principais recursos {#key-features}

- **Monitoramento de saúde** - Verificações de conectividade com o banco de dados com rastreamento de latência
- **Lógica de novas tentativas** - Novas tentativas automáticas com backoff exponencial
- **Novas tentativas de transação** - Reexecução de transações inteiras em falhas de serialização e deadlocks
- **Circuit Breaker** - Prevenção de falhas em cascata
- **Encerramento gracioso** - Encerramento limpo de conexões com o banco de dados
- **Métricas do pool** - Monitoramento de pool de conexões (`pg`, `mysql2`, `better-sqlite3`, tarn; outros pools reportam placeholders estáticos marcados com `detected: false`)

## Início rápido {#quick-start}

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

## Monitoramento de saúde {#health-monitoring}

### Verificação básica de saúde {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Níveis de status de saúde:**

- `healthy` - Latência < 100ms
- `degraded` - Latência de 100 a 500ms
- `unhealthy` - Latência > 500ms ou falha na conexão

### Com métricas do pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Verificação estendida de saúde {#extended-health-check}

`performHealthCheck` encapsula `checkDatabaseHealth` com um objeto de opções e modo detalhado:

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

### Monitoramento contínuo {#continuous-monitoring}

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

`HealthMonitor` implementa `Disposable`, portanto funciona com gerenciamento explícito de recursos (`using`):

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Métricas do banco de dados {#database-metrics}

`getMetrics` agrega estatísticas reais de consultas de um banco de dados encapsulado com `withDebug()` de `@kysera/debug`:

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
`getMetrics` funciona **apenas** em um banco de dados encapsulado com `withDebug` — caso contrário, lança um erro. Use o type guard `hasDatabaseMetrics(db)` para verificar se uma instância de banco de dados rastreia métricas.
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

## Padrões de resiliência {#resilience-patterns}

### Novas tentativas com backoff exponencial {#retry-with-exponential-backoff}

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

**Erros transitórios reconhecidos:**

- Rede: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL: `57P03`, `08006`, `40001`, `40P01` (deadlock)
- MySQL: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite: `SQLITE_BUSY`, `SQLITE_LOCKED`

### Wrapper reutilizável de novas tentativas {#reusable-retry-wrapper}

`createRetryWrapper` encapsula uma função uma única vez para que cada chamada tente novamente com as mesmas opções:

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

### Novas tentativas de transação (falhas de serialização e deadlocks) {#transaction-retry-serialization-failures--deadlocks}

Sob isolamento `SERIALIZABLE`/`REPEATABLE READ` — ou sempre que duas transações entram em deadlock — o banco de dados aborta uma delas e espera que a **aplicação** a reexecute. `withTransactionRetry` reexecuta todo o callback em uma **nova transação** a cada tentativa, de modo que tentativas abortadas não deixam escritas parciais e as novas tentativas veem os dados atuais:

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

**Códigos de erro repetidos** (por meio do padrão `shouldRetry: isSerializationError`):

| Dialeto | Códigos |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | número de erro 1205 (deadlock victim) |
| SQLite | `SQLITE_BUSY` (incluindo variantes `SQLITE_BUSY_*`) |

A cadeia `cause` de erros encapsulados é seguida (até 5 níveis).
`isSerializationError` é deliberadamente **mais restrito** do que `isTransientError`: quedas de conexão são excluídas porque uma transação interrompida no meio do commit pode já ter sido confirmada — reexecutá-la não é automaticamente seguro.

O Kysely 0.29.10 pode marcar um erro de driver como já confirmado (committed). Tanto `withRetry` quanto `withTransactionRetry` propagam esse erro sem outra tentativa, inclusive quando um wrapper carrega um código passível de nova tentativa ou um `shouldRetry` personalizado retorna true. Mantenha a exceção original em `cause` ao encapsular erros. A verificação analisa tanto `cause` quanto `AggregateError.errors`. Um grafo de erros ilegível ou cíclico, ou um que exceda 32 entradas, também bloqueia novas tentativas. Se o resultado do commit for desconhecido, concilie o resultado antes de enviar outra escrita.

Os padrões diferem de `withRetry` onde importa para conflitos:
`delayMs: 100`, `maxDelayMs: 2000` (ainda backoff exponencial + jitter),
`maxAttempts: 3`.

Duas regras para o callback:

1. **Ele deve ser seguro para reexecução.** Mantenha efeitos colaterais externos (publicações em filas, chamadas HTTP) fora do callback, ou torne-os idempotentes.
2. **Defina o isolamento dentro do callback se precisar** — emita `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (ou `REPEATABLE READ`) como a primeira instrução; cada nova tentativa o reaplica porque cada tentativa é uma transação totalmente nova.

Funciona tanto com `Kysely<DB>` quanto com `KyseraExecutor<DB>` — ele apenas chama `db.transaction().execute(fn)`, portanto um executor encapsulado por plugin mantém seus plugins ativos em cada tentativa.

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

**Estados do circuito:**

- `closed` - Operação normal
- `open` - Muitas falhas, requisições falham imediatamente
- `half-open` - Testando recuperação, permite uma requisição

**Contrato de concorrência:**
- `execute()`, `reset()` e `forceOpen()` serializam transições de estado por meio de um mutex interno — é por isso que são assíncronos
- `getState()`, `isOpen()` e `isClosed()` são leituras síncronas de snapshot (JavaScript é single-threaded, portanto leituras são atômicas e não precisam de mutex)
- Seguro para uso entre múltiplas requisições concorrentes

**CircuitBreakerError:**

`execute()` rejeita com `CircuitBreakerError` quando o circuito está aberto (`'Circuit breaker is open'`) ou enquanto uma requisição de teste half-open já está em andamento (`'Circuit breaker is testing recovery'`). Ele estende `DatabaseError` de `@kysera/core` e é exportado apenas do subcaminho `@kysera/infra/resilience`.

### Resiliência combinada {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Métricas do pool de conexões {#connection-pool-metrics}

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

O tipo de pool é detectado uma única vez na criação. Pools reconhecidos: `pg` (PostgreSQL), `mysql2`, `better-sqlite3` e **tarn.js** (o pool usado pelo `MssqlDialect` do kysely e pelo knex — detectado por meio de seus contadores públicos `numUsed()`/`numFree()`/`numPendingAcquires()`; o tarn possui `destroy()` em vez de `end()`, então faça cast para `DatabasePool` ao passá-lo).

Cada resultado carrega uma flag `detected` para que dashboards possam distinguir dados reais de placeholders:

- Pools reconhecidos → contadores reais com `detected: true`
- Qualquer outro tipo de pool → placeholders estáticos `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — trate-os como "desconhecido", não como utilização real

Nota para MSSQL: o `MssqlDialect` do kysely constrói seu pool tarn internamente e não o expõe, portanto, em uma configuração típica de MSSQL no kysely, não há objeto de pool para passar para `createMetricsPool` — você só obtém métricas do tarn quando constrói ou mantém o pool tarn por conta própria.

## Encerramento gracioso {#graceful-shutdown}

### Manipuladores de sinal automáticos {#automatic-signal-handlers}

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

### Encerramento manual {#manual-shutdown}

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

### Controlador de encerramento {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Semântica de drenagem {#drain-semantics}

O que `gracefulShutdown` realmente faz: executa seu hook `onShutdown`, depois chama `db.destroy()`, competindo tudo contra `timeout`. O comportamento de drenagem, portanto, vem do destroy do **driver**, não do Kysera:

- **Consultas em andamento: drenadas, não interrompidas.** Com o driver `pg`, `destroy()` é `pool.end()`, que aguarda o retorno das conexões alocadas — uma consulta já em execução é concluída normalmente e o encerramento é resolvido após o término dela (verificado por um teste de integração contra PostgreSQL ativo). O `pool.end()` do `mysql2` se comporta da mesma maneira.
- **Novo trabalho: NÃO bloqueado.** Nada impede outro código de emitir consultas enquanto o encerramento está em andamento; consultas que perdem a janela falham com "driver has already been destroyed". `isShuttingDown()` no controlador é uma flag que você pode verificar, não um bloqueio.
- **Em caso de timeout: rejeitado, não cancelado.** Se a drenagem levar mais tempo que `timeout`, `gracefulShutdown` rejeita — mas `db.destroy()` continua executando em segundo plano (uma corrida de promises não pode cancelá-lo).

O padrão para uma drenagem limpa é: **interromper entrada → aguardar trabalho em andamento → encerrar o pool**:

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

## Referência da API {#api-reference}

### Tipos de saúde {#health-types}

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

Consulte [Métricas do banco de dados](#database-metrics) para `GetMetricsOptions`, `MetricsResult` e o type guard `hasDatabaseMetrics`.

### Tipos de resiliência {#resilience-types}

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

### Classe CircuitBreaker {#circuitbreaker-class}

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

### Tipos de encerramento {#shutdown-types}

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

## Boas práticas {#best-practices}

1. **Sempre use monitoramento de saúde em produção**
2. **Combine novas tentativas e circuit breaker** para resiliência máxima
3. **Defina timeouts apropriados** compatíveis com seu SLA
4. **Monitore métricas do pool** para evitar esgotamento de conexões
5. **Registre manipuladores de encerramento cedo** para evitar vazamentos
