---
title: "@kysera/infra"
description: "Référence API des utilitaires d'infrastructure"
slug: "/fr/docs/api/infra"
locale: "fr"
canonicalId: "api/infra"
canonicalSha256: "51c052564892bac4"
---

# @kysera/infra {#kysera-infra}

Utilitaires d'infrastructure pour Kysera — surveillance de l'état de santé, modèles de résilience et arrêt gracieux.

## Installation {#installation}

```bash
npm install @kysera/infra kysely
```

## Aperçu {#overview}

**Dépendances :** @kysera/core (peer : kysely >=0.29.0)

:::info{title="Type de paquet"}
Il s'agit d'un **paquet utilitaire** fournissant des fonctionnalités d'infrastructure et de résilience. Il ne fait pas partie du modèle Repository/DAL — il fonctionne directement avec des instances Kysely.
:::

## Exports du module {#module-exports}

Tout est disponible depuis la racine du paquet, ainsi que via quatre sous-chemins d'export pour des imports ciblés :

```typescript
import { checkDatabaseHealth, CircuitBreaker } from '@kysera/infra' // Package root
import { performHealthCheck, getMetrics } from '@kysera/infra/health' // Health checks & metrics
import { withRetry, CircuitBreakerError } from '@kysera/infra/resilience' // Retry & circuit breaker
import { createMetricsPool } from '@kysera/infra/pool' // Pool metrics
import { registerShutdownHandlers } from '@kysera/infra/shutdown' // Graceful shutdown
```

:::note
`CircuitBreakerError` est exportée **uniquement** depuis le sous-chemin `@kysera/infra/resilience`, et non depuis la racine du paquet.
:::

## Fonctionnalités principales {#key-features}

- **Surveillance de l'état de santé** - Vérifications de connectivité à la base de données avec suivi de la latence
- **Logique de nouvelle tentative** - Nouvelles tentatives automatiques avec délai exponentiel
- **Nouvelle tentative de transaction** - Réexécution de transactions complètes en cas d'échecs de sérialisation et d'interblocages
- **Disjoncteur (Circuit Breaker)** - Prévention des défaillances en cascade
- **Arrêt gracieux** - Fermeture propre des connexions à la base de données
- **Métriques du pool** - Surveillance du pool de connexions (`pg`, `mysql2`, `better-sqlite3`, tarn ; les autres pools renvoient des valeurs fictives statiques marquées `detected: false`)

## Démarrage rapide {#quick-start}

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

## Surveillance de l'état de santé {#health-monitoring}

### Vérification de santé de base {#basic-health-check}

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const result = await checkDatabaseHealth(db)
console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
```

**Niveaux d'état de santé :**

- `healthy` - Latence < 100 ms
- `degraded` - Latence 100-500 ms
- `unhealthy` - Latence > 500 ms ou échec de connexion

### Avec les métriques du pool {#with-pool-metrics}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

const metricsPool = createMetricsPool(pgPool)
const result = await checkDatabaseHealth(db, metricsPool)

console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

### Vérification de santé étendue {#extended-health-check}

`performHealthCheck` encapsule `checkDatabaseHealth` avec un objet d'options et un mode verbeux :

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

### Surveillance continue {#continuous-monitoring}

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

`HealthMonitor` implémente `Disposable`, ce qui le rend compatible avec la gestion explicite des ressources (`using`) :

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30000 })
  monitor.start()
} // Automatically stopped when scope exits (Symbol.dispose calls stop())
```

### Métriques de la base de données {#database-metrics}

`getMetrics` agrège les statistiques réelles des requêtes d'une base de données enveloppée avec `withDebug()` de `@kysera/debug` :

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
`getMetrics` fonctionne **uniquement** sur une base de données enveloppée avec `withDebug` — elle lève une erreur dans le cas contraire. Utilisez le garde de type `hasDatabaseMetrics(db)` pour vérifier si une instance de base de données suit les métriques.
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

## Modèles de résilience {#resilience-patterns}

### Nouvelle tentative avec délai exponentiel {#retry-with-exponential-backoff}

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

**Erreurs transitoires reconnues :**

- Réseau : `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- PostgreSQL : `57P03`, `08006`, `40001`, `40P01` (interblocage)
- MySQL : `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`
- SQLite : `SQLITE_BUSY`, `SQLITE_LOCKED`

### Enveloppe de nouvelle tentative réutilisable {#reusable-retry-wrapper}

`createRetryWrapper` enveloppe une fonction une seule fois afin que chaque appel réessaie avec les mêmes options :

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

### Nouvelle tentative de transaction (échecs de sérialisation et interblocages) {#transaction-retry-serialization-failures--deadlocks}

Sous un niveau d'isolation `SERIALIZABLE`/`REPEATABLE READ` — ou chaque fois que deux
transactions entrent en interblocage — la base de données abandonne l'une d'elles et attend de
l'**application** qu'elle la réexécute. `withTransactionRetry` réexécute l'intégralité du
callback dans une **nouvelle transaction** à chaque tentative, afin que les tentatives abandonnées ne laissent aucune
écriture partielle et que les nouvelles tentatives voient les données à jour :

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

**Codes d'erreur donnant lieu à une nouvelle tentative** (via l'option par défaut `shouldRetry: isSerializationError`) :

| Dialecte | Codes |
|---|---|
| PostgreSQL | `40001` (serialization_failure), `40P01` (deadlock_detected) |
| MySQL | `ER_LOCK_DEADLOCK`/1213, `ER_LOCK_WAIT_TIMEOUT`/1205 |
| MSSQL | numéro d'erreur 1205 (victime d'interblocage) |
| SQLite | `SQLITE_BUSY` (y compris les variantes `SQLITE_BUSY_*`) |

La chaîne `cause` des erreurs enveloppées est parcourue (jusqu'à 5 niveaux).
`isSerializationError` est délibérément **plus restrictive** que `isTransientError` :
les coupures de connexion sont exclues car une transaction interrompue en plein commit
peut déjà avoir été validée — la réexécuter n'est pas automatiquement sûr.

Kysely 0.29.10 peut marquer une erreur de pilote comme déjà validée.
`withRetry` et `withTransactionRetry` propagent tous deux cette erreur sans nouvelle
tentative, y compris lorsqu'une enveloppe porte un code réessayable ou qu'une fonction
`shouldRetry` personnalisée renvoie `true`. Conservez l'exception d'origine dans `cause` lors de
l'enveloppement d'erreurs. La protection vérifie à la fois `cause` et `AggregateError.errors`.
Un graphe d'erreurs illisible, cyclique ou dépassant 32 entrées bloque
également les nouvelles tentatives. Si l'issue du commit est inconnue, réconciliez le résultat
avant de soumettre une autre écriture.

Les valeurs par défaut diffèrent de `withRetry` là où c'est pertinent pour les conflits :
`delayMs: 100`, `maxDelayMs: 2000` (toujours avec délai exponentiel + gigue),
`maxAttempts: 3`.

Deux règles pour le callback :

1. **Il doit pouvoir être réexécuté sans risque.** Gardez les effets de bord externes (publications
   dans une file d'attente, appels HTTP) en dehors du callback, ou rendez-les idempotents.
2. **Définissez le niveau d'isolation à l'intérieur du callback si vous en avez besoin** — exécutez
   `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` (ou `REPEATABLE READ`) en tant que
   première instruction ; chaque nouvelle tentative le réapplique car chaque essai est une
   toute nouvelle transaction.

Fonctionne aussi bien avec `Kysely<DB>` qu'avec `KyseraExecutor<DB>` — il appelle uniquement
`db.transaction().execute(fn)`, de sorte qu'un exécuteur enveloppé par des plugins garde ses
plugins actifs à chaque tentative.

### Disjoncteur (Circuit Breaker) {#circuit-breaker}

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

**États du circuit :**

- `closed` - Fonctionnement normal
- `open` - Trop d'échecs, les requêtes échouent immédiatement
- `half-open` - Test de rétablissement, autorise une requête

**Contrat de concurrence :**
- `execute()`, `reset()` et `forceOpen()` sérialisent les transitions d'état via un mutex interne — c'est pourquoi elles sont asynchrones
- `getState()`, `isOpen()` et `isClosed()` sont des lectures synchrones d'instantané (JavaScript est monothread, donc les lectures sont atomiques et ne nécessitent pas de mutex)
- Sûr à utiliser simultanément sur plusieurs requêtes concurrentes

**CircuitBreakerError :**

`execute()` rejette avec `CircuitBreakerError` lorsque le circuit est ouvert (`'Circuit breaker is open'`) ou lorsqu'une requête de test en état semi-ouvert est déjà en cours (`'Circuit breaker is testing recovery'`). Elle étend `DatabaseError` de `@kysera/core` et est exportée uniquement depuis le sous-chemin `@kysera/infra/resilience`.

### Résilience combinée {#combined-resilience}

```typescript
const result = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').execute(), { maxAttempts: 3 })
)
```

## Métriques du pool de connexions {#connection-pool-metrics}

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

Le type de pool est détecté une seule fois à la création. Pools reconnus : `pg` (PostgreSQL), `mysql2`, `better-sqlite3` et **tarn.js** (le pool utilisé par `MssqlDialect` de kysely et knex — détecté via ses compteurs publics `numUsed()`/`numFree()`/`numPendingAcquires()` ; tarn dispose de `destroy()` au lieu de `end()`, donc transtypez-le en `DatabasePool` lorsque vous le passez en paramètre).

Chaque résultat porte un indicateur `detected` afin que les tableaux de bord puissent distinguer les données réelles des valeurs fictives :

- Pools reconnus → compteurs réels avec `detected: true`
- Tout autre type de pool → valeurs fictives statiques `{ total: 10, idle: 0, active: 0, waiting: 0, detected: false }` — traitez-les comme « inconnu », et non comme une utilisation réelle

Remarque pour MSSQL : `MssqlDialect` de kysely construit son pool tarn en interne et ne l'expose pas ; dans une configuration kysely MSSQL classique, il n'y a donc aucun objet pool à fournir à `createMetricsPool` — vous obtenez les métriques tarn uniquement lorsque vous construisez ou détenez vous-même le pool tarn.

## Arrêt gracieux {#graceful-shutdown}

### Gestionnaires de signaux automatiques {#automatic-signal-handlers}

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

### Arrêt manuel {#manual-shutdown}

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

### Contrôleur d'arrêt {#shutdown-controller}

```typescript
import { createShutdownController } from '@kysera/infra'

const shutdown = createShutdownController(db, { timeout: 10000 })
shutdown.registerSignals()

if (!shutdown.isShuttingDown()) {
  await shutdown.execute()
}
```

### Sémantique de drainage {#drain-semantics}

Ce que fait réellement `gracefulShutdown` : exécuter votre hook `onShutdown`, puis appeler
`db.destroy()`, en mettant le tout en compétition avec `timeout`. Le comportement de drainage
provient donc du `destroy` du **pilote**, et non de Kysera :

- **Requêtes en cours : drainées, pas interrompues.** Avec le pilote `pg`,
  `destroy()` correspond à `pool.end()`, qui attend que les connexions empruntées soient
  restituées — une requête déjà en cours s'achève normalement et l'arrêt se résout
  après sa fin (vérifié par un test d'intégration sur une instance PostgreSQL réelle).
  `pool.end()` de `mysql2` se comporte de la même manière.
- **Nouvelles tâches : NON bloquées.** Rien n'empêche d'autre code d'émettre des requêtes
  pendant que l'arrêt est en cours ; les requêtes qui manquent la fenêtre échouent avec
  « driver has already been destroyed ». `isShuttingDown()` sur le contrôleur
  est un indicateur que vous pouvez consulter, pas une barrière.
- **En cas de dépassement de délai : rejeté, pas annulé.** Si le drainage prend plus de temps que
  `timeout`, `gracefulShutdown` rejette la promesse — mais `db.destroy()` continue de s'exécuter en
  arrière-plan (une course de promesses ne peut pas l'annuler).

Le modèle pour un drainage propre est : **arrêter l'admission → attendre les tâches en cours →
fermer le pool** :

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

## Référence API {#api-reference}

### Types de santé {#health-types}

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

Voir [Métriques de la base de données](#database-metrics) pour `GetMetricsOptions`, `MetricsResult` et le garde de type `hasDatabaseMetrics`.

### Types de résilience {#resilience-types}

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

### Types de pool {#pool-types}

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

### Types d'arrêt {#shutdown-types}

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

## Bonnes pratiques {#best-practices}

1. **Utilisez toujours la surveillance de l'état de santé en production**
2. **Combinez les nouvelles tentatives et le disjoncteur** pour une résilience maximale
3. **Définissez des délais d'expiration appropriés** adaptés à votre SLA
4. **Surveillez les métriques du pool** pour éviter l'épuisement des connexions
5. **Enregistrez les gestionnaires d'arrêt tôt** afin d'éviter les fuites
