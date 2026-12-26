---
title: "@kysera/debug"
description: "Référence API des utilitaires de débogage"
slug: "/fr/docs/api/debug"
locale: "fr"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Utilitaires de débogage pour Kysera - journalisation des requêtes, profilage, formatage SQL et analyse des performances.

## Installation {#installation}

```bash
npm install @kysera/debug
```

## Vue d'ensemble {#overview}

**Dépendances :** @kysera/core (peer : kysely >=0.29.0)

:::info{title="Type de package"}
Il s'agit d'un **package utilitaire** fournissant des fonctionnalités de débogage et de surveillance. Il ne fait pas partie du modèle Repository/DAL — il encapsule directement les instances Kysely.
:::

## Fonctionnalités clés {#key-features}

- **Journalisation des requêtes** - Journalisation automatique des requêtes SQL et des temps d'exécution
- **Métriques de performance** - Collecte et analyse des données de performance des requêtes
- **Détection des requêtes lentes** - Identification et alerte sur les requêtes de base de données lentes
- **Formatage SQL** - Formatage et coloration du SQL pour une meilleure lisibilité
- **Profilage des requêtes** - Analyse détaillée des performances avec statistiques
- **Tampon circulaire** - Stockage des métriques économe en mémoire

## Démarrage rapide {#quick-start}

```typescript
import { Kysely } from 'kysely'
import { withDebug } from '@kysera/debug'

// Wrap your database with debug capabilities
const debugDb = withDebug(db)

// Execute queries - they're automatically logged and timed
await debugDb.selectFrom('users').selectAll().execute()

// Get collected metrics
const metrics = debugDb.getMetrics()
console.log(`Executed ${metrics.length} queries`)
```

## withDebug() {#withdebug}

Encapsule une instance de base de données Kysely avec des capacités de débogage.

```typescript
const debugDb = withDebug(db, {
  logQuery: true,
  logParams: true,
  slowQueryThreshold: 100,
  maxMetrics: 1000,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query detected: ${duration}ms`)
  }
})
```

### DebugOptions {#debugoptions}

```typescript
interface DebugOptions {
  logQuery?: boolean // Log query SQL (default: true)
  logParams?: boolean // Log query parameters (default: false)
  slowQueryThreshold?: number // Threshold in ms (default: 100)
  onSlowQuery?: (sql: string, duration: number) => void
  logger?: KyseraLogger // Custom logger
  maxMetrics?: number // Max metrics in buffer (default: 1000)
}
```

:::caution{title="Données des requêtes"}
`logParams: false` supprime la journalisation des paramètres. Le tampon de métriques en mémoire inclut toujours les valeurs liées. Évitez d'exporter les métriques brutes vers des journaux partagés. Définissez `logQuery: false` pour désactiver les journaux SQL ordinaires et fournissez un callback `onSlowQuery` sûr si le SQL des requêtes lentes doit également être protégé.
:::

Avec `logParams: true`, les valeurs bigint sont journalisées sous forme de chaînes décimales. Les cycles et les hooks `toJSON` qui lèvent une exception produisent `<unserializable>`. Un logger de diagnostic ou un callback de requête lente qui lève une exception ou rejette une promesse ne transforme pas une opération de base de données réussie en échec.

### Méthodes de DebugDatabase {#debugdatabase-methods}

```typescript
interface DebugDatabase<DB> extends Kysely<DB> {
  getMetrics(): QueryMetrics[] // Get all collected metrics
  clearMetrics(): void // Clear collected metrics
}
```

### QueryMetrics {#querymetrics}

```typescript
interface QueryMetrics {
  sql: string // SQL query string
  params?: unknown[] // Query parameters
  duration: number // Execution time in ms
  timestamp: number // When query was executed
}
```

## QueryProfiler {#queryprofiler}

Profileur avancé pour une analyse détaillée des performances.

```typescript standalone
import { QueryProfiler } from '@kysera/debug'

const profiler = new QueryProfiler({ maxQueries: 500 })

// Record queries
profiler.record({
  sql: 'SELECT * FROM users WHERE id = $1',
  params: [123],
  duration: 10.5,
  timestamp: Date.now()
})

// Get summary
const summary = profiler.getSummary()
console.log(`Total: ${summary.totalQueries}`)
console.log(`Average: ${summary.averageDuration.toFixed(2)}ms`)
console.log(`Slowest: ${summary.slowestQuery?.duration.toFixed(2)}ms`)

// Get slow queries
const slowQueries = profiler.getSlowQueries(50)

// Get top 10 slowest
const top10 = profiler.getSlowestQueries(10)

// Get count of recorded queries
console.log(`Recorded: ${profiler.count} queries`)

// Clear all recorded queries
profiler.clear()
```

### ProfilerOptions {#profileroptions}

```typescript
interface ProfilerOptions {
  maxQueries?: number // Max queries kept in memory (default: 1000)
}
```

Lorsque la limite est atteinte, les requêtes enregistrées les plus anciennes sont écrasées (reposant sur un [CircularBuffer](#circularbuffer)).

### Méthodes de QueryProfiler {#queryprofiler-methods}

| Méthode                     | Retourne          | Description                                        |
| --------------------------- | ----------------- | -------------------------------------------------- |
| `record(metrics)`           | `void`            | Enregistrer l'exécution d'une requête              |
| `getSummary()`              | `ProfilerSummary` | Obtenir les statistiques agrégées                  |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Obtenir les requêtes plus lentes que le seuil (ms) |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Obtenir les N requêtes les plus lentes             |
| `clear()`                   | `void`            | Effacer toutes les requêtes enregistrées           |
| `count` (accesseur)         | `number`          | Obtenir le nombre de requêtes enregistrées         |

### ProfilerSummary {#profilersummary}

```typescript
interface ProfilerSummary {
  totalQueries: number
  totalDuration: number
  averageDuration: number
  slowestQuery: QueryMetrics | null
  fastestQuery: QueryMetrics | null
  queries: QueryMetrics[]
}
```

## CircularBuffer {#circularbuffer}

Le tampon circulaire de taille fixe qui sous-tend le stockage des métriques est exporté pour une utilisation autonome. Lorsqu'il est plein, l'entrée la plus ancienne est écrasée.

```typescript standalone
import { CircularBuffer } from '@kysera/debug'

const buffer = new CircularBuffer<number>(3)

buffer.add(1)
buffer.add(2)
buffer.add(3)
buffer.add(4) // Overwrites oldest (1)

buffer.getOrdered() // [2, 3, 4] - chronological order
buffer.getRaw() // Storage order (not chronological)
buffer.size // 3 (current item count)
buffer.capacity // 3 (maximum size)
buffer.isFull // true
buffer.isEmpty // false
buffer.clear() // Remove all items
```

### API de CircularBuffer {#circularbuffer-api}

| Membre                 | Retourne  | Description                                                              |
| ---------------------- | --------- | ------------------------------------------------------------------------ |
| `add(item)`            | `void`    | Ajouter un élément en écrasant le plus ancien lorsqu'il est plein - O(1) |
| `getOrdered()`         | `T[]`     | Copie des éléments dans l'ordre chronologique - O(n)                     |
| `getRaw()`             | `T[]`     | Copie des éléments dans l'ordre de stockage - O(n)                       |
| `clear()`              | `void`    | Supprimer tous les éléments                                              |
| `size` (accesseur)     | `number`  | Nombre actuel d'éléments                                                 |
| `capacity` (accesseur) | `number`  | Nombre maximal d'éléments                                                |
| `isFull` (accesseur)   | `boolean` | Indique si le tampon a atteint sa capacité                               |
| `isEmpty` (accesseur)  | `boolean` | Indique si le tampon ne contient aucun élément                           |

Le constructeur lève une exception si `maxSize` n'est pas un entier positif.

## Fonctions de formatage SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formate le SQL avec des retours à la ligne avant les principaux mots-clés.

```typescript standalone
import { formatSQL } from '@kysera/debug'

const sql = 'SELECT id, name FROM users WHERE active = true ORDER BY name'
console.log(formatSQL(sql))
// SELECT id, name
// FROM users
// WHERE active = true
// ORDER BY name
```

### formatSQLPretty() {#formatsqlpretty}

Formate le SQL avec une indentation pour les requêtes imbriquées.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Supprime les espaces inutiles.

```typescript standalone
import { minifySQL } from '@kysera/debug'

const sql = `
  SELECT id, name
  FROM users
`
console.log(minifySQL(sql))
// SELECT id, name FROM users
```

### highlightSQL() {#highlightsql}

Met en évidence les mots-clés SQL avec des codes couleur ANSI pour le terminal.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Exemples d'utilisation {#usage-examples}

### Détection des requêtes lentes {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Surveillance en production {#production-monitoring}

```typescript
const debugDb = withDebug(db, {
  logQuery: false, // Don't log in production
  slowQueryThreshold: 200,
  maxMetrics: 100,
  onSlowQuery: (sql, duration) => {
    apm.recordTransaction({
      type: 'db.query',
      duration,
      metadata: { sql }
    })

    if (duration > 1000) {
      alerting.critical('Query exceeded 1 second', { sql, duration })
    }
  }
})

// Periodic metrics reporting
setInterval(() => {
  const metrics = debugDb.getMetrics()
  if (metrics.length > 0) {
    const avgDuration = metrics.reduce((sum, m) => sum + m.duration, 0) / metrics.length
    monitoring.gauge('db.query.avg_duration', avgDuration)
    debugDb.clearMetrics()
  }
}, 60000)
```

### Logger personnalisé {#custom-logger}

```typescript
import type { KyseraLogger } from '@kysera/core'

const customLogger: KyseraLogger = {
  trace: message => loggingService.trace('db-query', message),
  debug: message => loggingService.debug('db-query', message),
  info: message => loggingService.info('db-query', message),
  warn: message => loggingService.warn('db-query', message),
  error: message => loggingService.error('db-query', message),
  fatal: message => loggingService.fatal('db-query', message)
}

const debugDb = withDebug(db, { logger: customLogger })
```

## Considérations sur les performances {#performance-considerations}

### Gestion de la mémoire {#memory-management}

Le plugin de débogage utilise un **tampon circulaire** pour stocker efficacement les métriques :

- Limite par défaut : 1 000 métriques
- Métriques les plus anciennes automatiquement écrasées lorsque la limite est atteinte
- Configurable via l'option `maxMetrics`
- **Insertion en O(1)** - aucun décalage ni réallocation de tableau
- **Récupération en O(n)** - `getMetrics()` copie les entrées dans l'ordre chronologique (en gérant le bouclage)
- Surcoût mémoire minimal - tableau de taille fixe
- Aucune pression sur le ramasse-miettes due au redimensionnement de tableau

### Utilisation en production {#production-usage}

<!-- doc-snippet: skip -->
```typescript
// Disable verbose logging
const debugDb = withDebug(db, {
  logQuery: false,
  logParams: false
})

// Use slow query detection only
const debugDb = withDebug(db, {
  logQuery: false,
  slowQueryThreshold: 500,
  onSlowQuery: (sql, duration) => monitoring.recordSlowQuery({ sql, duration })
})

// Smaller buffer for production
const debugDb = withDebug(db, {
  maxMetrics: 100
})
```
