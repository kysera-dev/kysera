---
title: "Opérations en production"
description: "Vérifications de santé, métriques de pool, nouvelles tentatives, coupe-circuits et arrêt gracieux avec @kysera/infra"
slug: "/fr/docs/guides/production"
locale: "fr"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Opérations en production {#production-operations}

`@kysera/infra` regroupe les briques opérationnelles dont un service adossé à une base de données a besoin en production : vérifications de santé, métriques de pool de connexions, nouvelles tentatives avec temporisation, coupe-circuit et arrêt gracieux. Il ne possède aucune dépendance d'exécution tierce et fonctionne avec n'importe quel dialecte Kysely.

```bash
pnpm add @kysera/infra
```

Tout est disponible depuis la racine du paquet, et chaque module est également exposé en tant que sous-chemin pour des imports plus précis :

| Sous-chemin                | Contenu                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` est exportée **uniquement** depuis le sous-chemin `@kysera/infra/resilience`, et non depuis la racine du paquet. Importez-la depuis ce sous-chemin lorsque vous avez besoin de vérifications `instanceof`.

:::

## Vérifications de santé {#health-checks}

`checkDatabaseHealth` exécute une requête ping légère (`SELECT 1`, avec un délai d'expiration de 5 secondes) et classe le résultat selon la latence : en dessous de 100&nbsp;ms, l'état est `healthy`, en dessous de 500&nbsp;ms, il est `degraded`, et tout délai supérieur — ou toute erreur — donne `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

La structure du résultat :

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

`performHealthCheck` est une variante étendue qui accepte un objet d'options (`HealthCheckOptions`) : `pool` pour les métriques de connexion, `verbose` pour inclure des diagnostics supplémentaires (le champ `databaseVersion` est actuellement un espace réservé) et un `logger` personnalisé.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Métriques de pool {#pool-metrics}

`createMetricsPool` encapsule un pool de connexions de pilote (sans le modifier) et ajoute une méthode `getMetrics()` retournant `{ total, active, idle, waiting }`. Passez le pool encapsulé aux fonctions de vérification de santé pour obtenir `poolMetrics` dans les résultats.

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

La détection du pilote s'effectue une seule fois, au moment de la création :

- **`pg`** (PostgreSQL) — métriques réelles issues de `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — métriques réelles issues des listes internes de connexions ; `waiting` vaut toujours `0` (`mysql2` ne l'expose pas)
- **`better-sqlite3`** — SQLite n'utilise pas de pool ; rapporte une connexion unique statique (`total: 1`)
- **tarn.js** (le pool utilisé par `MssqlDialect` de Kysely et knex) — métriques réelles issues de `numUsed()` / `numFree()` / `numPendingAcquires()`, si vous détenez vous-même l'objet pool (`MssqlDialect` de Kysely crée son pool tarn en interne et ne l'expose pas)
- **Tout autre pilote** — valeurs statiques par défaut (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Chaque résultat inclut `detected: boolean` — `true` lorsque les valeurs proviennent d'un pool reconnu, `false` pour les valeurs par défaut. Déclenchez vos alertes sur une saturation réelle, jamais sur des valeurs avec `detected: false`.

## Surveillance continue {#continuous-monitoring}

`HealthMonitor` exécute `checkDatabaseHealth` à intervalle régulier et transmet chaque résultat à une fonction de rappel. Les vérifications qui se chevauchent sont ignorées (si une vérification dépasse l'intervalle, le cycle suivant est abandonné plutôt qu'empilé).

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

`HealthMonitor` implémente `Disposable`, donc avec la gestion explicite des ressources (TypeScript 5.2+), il s'arrête automatiquement à la sortie de la portée :

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Nouvelles tentatives avec temporisation {#retry-with-backoff}

`withRetry` réexécute une fonction en cas d'échecs transitoires avec une temporisation exponentielle et une gigue aléatoire :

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

`RetryOptions` et leurs valeurs par défaut :

| Option         | Valeur par défaut  | Signification                                                           |
| -------------- | ------------------ | ----------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Nombre total de tentatives (doit être au moins égal à 1)                |
| `delayMs`      | `1000`             | Délai initial entre les tentatives                                      |
| `maxDelayMs`   | `30000`            | Plafond de la temporisation exponentielle (doit être ≥ `delayMs`)       |
| `backoff`      | `true`             | Temporisation exponentielle (`delayMs * 2^attempt`)                     |
| `jitterFactor` | `0.25`             | Fait varier chaque délai de ±25 % pour éviter une avalanche de requêtes |
| `shouldRetry`  | `isTransientError` | Prédicat déterminant si une erreur peut faire l'objet d'un nouvel essai |
| `onRetry`      | —                  | Rappel `(attempt, error)` exécuté avant chaque nouvelle tentative       |

Le prédicat par défaut, `isTransientError`, vérifie le champ `code` de l'erreur (et `number` pour MSSQL) par rapport aux familles d'erreurs transitoires connues :

- **Réseau** : `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL** : classe d'échec de connexion (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), échec de sérialisation `40001`, interblocage `40P01`
- **MySQL** : `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite** : `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL** : délai d'attente dépassé (`-2`), interblocage (`1205`), délai d'attente de verrou (`1222`), erreurs de connexion (`-1`, `233`, `10054`, `10053`)

Pour créer une fonction réutilisable avec nouvelles tentatives au lieu d'envelopper chaque site d'appel, utilisez `createRetryWrapper` :

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Réessayer des transactions entières {#retrying-whole-transactions}

`withRetry` réexécute une *fonction* ; ce comportement est inadapté aux transactions qui perdent une course de sérialisation — la transaction échouée est annulée, et la nouvelle tentative doit être une **nouvelle transaction** qui relit les données actuelles. Utilisez `withTransactionRetry` pour cela :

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

Elle ne réessaie que les véritables erreurs justifiant une réexécution (`isSerializationError`) : PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (victime d'interblocage), SQLite `SQLITE_BUSY*`. Les erreurs de connexion sont délibérément **exclues** des nouvelles tentatives — une transaction interrompue en cours de validation peut tout de même avoir été validée, et la réexécuter aveuglément risquerait de l'appliquer deux fois. Gardez les effets de bord externes (e-mails, publications dans une file) en dehors du rappel : chaque tentative le réexécute depuis le début.

## Coupe-circuit {#circuit-breaker}

`CircuitBreaker` échoue rapidement une fois qu'un seuil d'échecs est atteint, au lieu de continuer à solliciter une base de données déjà indisponible. États : `closed` (normal), `open` (rejet immédiat), `half-open` (après `resetTimeMs`, une requête sonde est autorisée ; un succès referme le circuit, un échec le rouvre). Un succès à l'état fermé réinitialise le compteur d'échecs consécutifs.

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

L'inspection est synchrone ; la mutation d'état est asynchrone (protégée par mutex) :

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Les nouvelles tentatives et le coupe-circuit se composent naturellement — placez la logique de nouvelle tentative *à l'intérieur* du coupe-circuit afin que les tentatives comptent comme un seul appel protégé :

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Arrêt gracieux {#graceful-shutdown}

`gracefulShutdown` exécute un hook `onShutdown` optionnel, puis `db.destroy()`, en parallèle d'un délai d'expiration (30 s par défaut ; la promesse est rejetée avec une erreur de délai dépassé s'il est atteint). `registerShutdownHandlers` relie ce mécanisme aux signaux du processus :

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

À la réception d'un signal, il ferme la base de données et quitte avec le code 0 (ou 1 en cas d'échec). Les signaux en double pendant l'arrêt sont ignorés. Dans les environnements d'exécution ne prenant pas en charge les signaux de processus, il journalise un avertissement et n'enregistre rien — utilisez `createShutdownController` pour un contrôle manuel dans ce cas :

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` est un simple wrapper autour de `db.destroy()` fourni par souci de symétrie.

### Ce qui se vide réellement (et ce qui ne se vide pas) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` ajoute un délai d'expiration et un hook autour de `db.destroy()` — le drainage lui-même dépend du comportement du pilote :

- **Les requêtes en cours se terminent.** La méthode `destroy()` du pilote `pg` correspond à `pool.end()`, qui attend les connexions empruntées au lieu de les tuer (vérifié par un test d'intégration sur une instance PostgreSQL réelle) ; `mysql2` se comporte de la même façon.
- **Les nouvelles requêtes ne sont pas bloquées.** Toute requête émise après le début de la destruction échoue avec « driver has already been destroyed ». L'arrêt n'est pas un filtre d'entrée de requêtes.
- **Le `timeout` rejette la promesse, il n'annule pas l'opération.** Après un rejet pour dépassement de délai, l'appel `destroy()` sous-jacent continue en arrière-plan.

L'ordre de drainage vous incombe donc : **stoppez d'abord les entrées** (fermez le serveur HTTP, cessez de consommer des tâches), **attendez la fin des traitements en cours**, et seulement ensuite appelez `gracefulShutdown` — c'est précisément le rôle du hook `onShutdown`.

## Métriques de requêtes {#query-metrics}

`getMetrics` de `@kysera/infra/health` agrège des statistiques réelles sur les requêtes — mais uniquement à partir d'une base de données encapsulée avec `withDebug` de [`@kysera/debug`](/fr/docs/api/debug), qui se charge de collecter les temps d'exécution par requête.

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

`getMetrics` **lève une exception** si l'instance n'a pas été encapsulée avec `withDebug` — il n'y a rien à agréger autrement. Protégez l'appel avec `hasDatabaseMetrics(db)` lorsque l'encapsulation est conditionnelle (par exemple activée uniquement en préproduction).

:::

## Tout assembler {#putting-it-together}

Un amorçage minimal pour la production combinant l'ensemble des composants :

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

Exposez la vérification de santé sur un point de terminaison (`/healthz` renvoyant 200 ou 503 selon `result.status`) et vous disposez de la boucle complète : sonde de vivacité pour votre orchestrateur, métriques pour la planification de capacité, résilience face aux pannes transitoires et fermeture propre des connexions lors des déploiements.

## Voir aussi {#related}

- [Bonnes pratiques](/fr/docs/guides/best-practices) — modèles généraux pour la production
- [Référence API @kysera/infra](/fr/docs/api/infra)
- [Référence API @kysera/debug](/fr/docs/api/debug) — journalisation et profilage des requêtes
- [Dépannage](/fr/docs/guides/troubleshooting)
