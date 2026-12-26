---
title: "Operações em Produção"
description: "Health checks, métricas de pool, retentativas, circuit breakers e encerramento gracioso com @kysera/infra"
slug: "/pt-br/docs/guides/production"
locale: "pt-br"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Operações em Produção {#production-operations}

O `@kysera/infra` reúne os blocos operacionais fundamentais de que um serviço baseado em banco de dados precisa em produção: verificações de integridade (health checks), métricas do pool de conexões, retentativas com backoff, circuit breaker e encerramento gracioso (graceful shutdown). Ele não possui dependências de runtime de terceiros e funciona com qualquer dialeto do Kysely.

```bash
pnpm add @kysera/infra
```

Tudo está disponível a partir da raiz do pacote, e cada módulo também é exposto como um subcaminho para importações mais granulares:

| Subcaminho                 | Conteúdo                                                       |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` é exportado **apenas** pelo subcaminho `@kysera/infra/resilience`, e não pela raiz do pacote. Importe-o a partir de lá quando precisar fazer verificações com `instanceof`.

:::

## Verificações de Saúde (Health Checks) {#health-checks}

`checkDatabaseHealth` executa uma consulta leve de ping (`SELECT 1`, com timeout de 5 segundos) e classifica o resultado pela latência: abaixo de 100&nbsp;ms é `healthy`, abaixo de 500&nbsp;ms é `degraded`, qualquer valor mais lento — ou qualquer erro — é `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

O formato do resultado:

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

`performHealthCheck` é uma variante estendida que aceita um objeto de opções (`HealthCheckOptions`): `pool` para métricas de conexão, `verbose` para incluir diagnósticos extras (o campo `databaseVersion` atualmente é um placeholder) e um `logger` personalizado.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Métricas de Pool {#pool-metrics}

`createMetricsPool` encapsula um pool de conexões do driver (sem modificá-lo) e adiciona um método `getMetrics()` que retorna `{ total, active, idle, waiting }`. Passe o pool encapsulado para as funções de health check para obter `poolMetrics` nos resultados.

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

A detecção do driver ocorre uma única vez, no momento da criação:

- **`pg`** (PostgreSQL) — métricas reais obtidas de `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — métricas reais obtidas das listas internas de conexão; `waiting` é sempre `0` (o mysql2 não expõe esse valor)
- **`better-sqlite3`** — o SQLite não possui pooling; reporta uma única conexão estática (`total: 1`)
- **tarn.js** (o pool por trás do `MssqlDialect` do kysely e do knex) — métricas reais obtidas de `numUsed()` / `numFree()` / `numPendingAcquires()`, caso você mesmo mantenha a referência do objeto de pool (o `MssqlDialect` do kysely cria seu pool tarn internamente e não o expõe)
- **Qualquer outro** — valores estáticos de placeholder (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Todo resultado inclui `detected: boolean` — `true` quando os números vieram de um pool reconhecido e `false` para os valores de placeholder. Configure alertas apenas para saturação real, nunca para números com `detected: false`.

## Monitoramento Contínuo {#continuous-monitoring}

`HealthMonitor` executa `checkDatabaseHealth` em intervalos regulares e envia cada resultado para um callback. Verificações sobrepostas são ignoradas (se uma verificação demorar mais que o intervalo, a próxima execução é descartada em vez de empilhada).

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

`HealthMonitor` implementa `Disposable`, portanto, com o gerenciamento explícito de recursos (TypeScript 5.2+), ele se encerra automaticamente ao sair do escopo:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Retentativa com Backoff {#retry-with-backoff}

`withRetry` reexecuta uma função em falhas transitórias usando backoff exponencial e jitter:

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

As opções de `RetryOptions` e seus valores padrão:

| Opção          | Padrão             | Significado                                                                |
| -------------- | ------------------ | -------------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Total de tentativas (deve ser no mínimo 1)                                 |
| `delayMs`      | `1000`             | Atraso inicial entre tentativas                                            |
| `maxDelayMs`   | `30000`            | Limite máximo para o backoff exponencial (deve ser ≥ `delayMs`)            |
| `backoff`      | `true`             | Backoff exponencial (`delayMs * 2^attempt`)                                |
| `jitterFactor` | `0.25`             | Aleatoriza cada atraso em ±25% para evitar thundering herd                 |
| `shouldRetry`  | `isTransientError` | Predicado que decide se um erro é passível de retentativa                  |
| `onRetry`      | —                  | Callback `(attempt, error)` executado antes de cada retentativa            |

O predicado padrão, `isTransientError`, verifica o `code` do erro (e `number`, no caso do MSSQL) em relação às famílias conhecidas de erros transitórios:

- **Rede**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: classe de falha de conexão (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), falha de serialização `40001`, deadlock `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: timeout (`-2`), deadlock (`1205`), lock timeout (`1222`), erros de conexão (`-1`, `233`, `10054`, `10053`)

Para criar uma função reutilizável com retentativa em vez de envolver cada ponto de chamada, use `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Retentativa de Transações Inteiras {#retrying-whole-transactions}

`withRetry` reexecuta uma *função*; isso é inadequado para transações que perdem uma
disputa de serialização — a transação que falhou sofre rollback, e a nova tentativa
precisa ser uma **nova transação** que leia novamente os dados atuais. Use
`withTransactionRetry` para isso:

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

Ele tenta novamente apenas erros genuínos de "execute-me novamente" (`isSerializationError`): PostgreSQL
`40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (vítima de deadlock), SQLite
`SQLITE_BUSY*`. Erros de conexão deliberadamente **não** são repetidos — uma
transação que caiu no meio do commit pode ter sido confirmada, portanto reexecutá-la
cegamente poderia aplicá-la duas vezes. Mantenha efeitos colaterais externos (e-mails, publicações em filas)
fora do callback: cada tentativa o executa novamente do início.

## Circuit Breaker {#circuit-breaker}

`CircuitBreaker` falha rapidamente assim que um limite de falhas é atingido, em vez de sobrecarregar um banco de dados que já está fora do ar. Estados: `closed` (normal), `open` (rejeitando imediatamente), `half-open` (após `resetTimeMs`, uma requisição de sonda é permitida; o sucesso fecha o circuito e a falha o reabre). Um sucesso enquanto `closed` zera o contador de falhas consecutivas.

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

A inspeção é síncrona; a mutação de estado é assíncrona (protegida por mutex):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Retentativa e breaker se compõem naturalmente — faça o retry *dentro* do breaker para que as retentativas contem como uma única chamada protegida:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Encerramento Gracioso (Graceful Shutdown) {#graceful-shutdown}

`gracefulShutdown` executa um hook `onShutdown` opcional e, em seguida, `db.destroy()`, competindo contra um timeout (padrão de 30 s; rejeita com um erro de timeout se excedido). `registerShutdownHandlers` conecta isso aos sinais do processo:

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

Ao receber um sinal, ele fecha o banco de dados e encerra com código 0 (ou 1 em caso de falha). Sinais duplicados durante o encerramento são ignorados. Em runtimes sem suporte a sinais de processo, ele registra um aviso e não registra nada — use `createShutdownController` para controle manual nesses casos:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` é um wrapper simples de `db.destroy()` para simetria.

### O Que Realmente Drena (e o Que Não Drena) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` adiciona um timeout e um hook ao redor de `db.destroy()` — a
drenagem em si depende do comportamento do driver:

- **Consultas em andamento terminam.** O `destroy()` do driver `pg` é
  `pool.end()`, que aguarda as conexões alocadas em vez de encerrá-las abruptamente
  (verificado por um teste de integração contra o PostgreSQL ativo); o `mysql2`
  se comporta da mesma forma.
- **Novas consultas não são bloqueadas.** Qualquer coisa emitida após o início do destroy
  falha com "driver has already been destroyed". O encerramento não é um portão de
  requisições.
- **O `timeout` rejeita, mas não cancela.** Após uma rejeição por timeout,
  o `destroy()` subjacente continua em segundo plano.

Portanto, a ordem de drenagem fica sob sua responsabilidade: **pare a entrada primeiro** (feche o servidor HTTP,
pare de puxar jobs), **aguarde seu trabalho em andamento** e só então chame
`gracefulShutdown` — exatamente para isso serve o hook `onShutdown`.

## Métricas de Consulta {#query-metrics}

`getMetrics` de `@kysera/infra/health` agrega estatísticas reais de consulta — mas apenas de um banco de dados encapsulado com `withDebug` de [`@kysera/debug`](/pt-br/docs/api/debug), que é o responsável por coletar os tempos por consulta.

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

`getMetrics` **lança um erro** se a instância não tiver sido encapsulada com `withDebug` — caso contrário, não há nada para agregar. Proteja a chamada com `hasDatabaseMetrics(db)` quando o encapsulamento for condicional (por exemplo, habilitado apenas em staging).

:::

## Juntando Tudo {#putting-it-together}

Um bootstrap mínimo de produção combinando as peças:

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

Exponha o health check em um endpoint (`/healthz` retornando 200/503 com base em `result.status`) e você terá o ciclo completo: liveness para o seu orquestrador, métricas para planejamento de capacidade, resiliência para falhas transitórias e encerramento limpo de conexões durante deploys.

## Relacionados {#related}

- [Boas Práticas](/pt-br/docs/guides/best-practices) — padrões gerais de produção
- [Referência da API do @kysera/infra](/pt-br/docs/api/infra)
- [Referência da API do @kysera/debug](/pt-br/docs/api/debug) — registro e profiling de consultas
- [Solução de Problemas](/pt-br/docs/guides/troubleshooting)
