---
title: "Aperçu de l'API"
description: "Aperçu de la référence API pour tous les paquets Kysera"
slug: "/fr/docs/api/overview"
locale: "fr"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Référence de l'API {#api-reference}

Documentation complète de l'API pour tous les paquets Kysera.

:::info{title="Qu'est-ce que Kysera ?"}
Kysera est une **boîte à outils d'accès aux données typée** construite sur Kysely, et non un ORM traditionnel. Elle fournit des modèles composables (Repository, DAL) ainsi que des plugins pour les fonctionnalités de base de données courantes, tout en conservant la philosophie légère de Kysely et un contrôle total du SQL.
:::

:::tip{title="Couche d'exécution unifiée"}
Kysera intègre désormais une **couche d'exécution unifiée** propulsée par `@kysera/executor`. Ce paquet fondamental permet aux plugins de fonctionner de manière transparente avec les modèles Repository et DAL grâce à l'interception de requêtes. [En savoir plus sur l'architecture](#architecture-overview).
:::

## Aperçu de l'architecture {#architecture-overview}

Kysera suit une architecture en couches avec `@kysera/executor` comme fondation :

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Concepts clés :**

- **@kysera/executor** encapsule les instances Kysely avec des capacités d'interception par plugins
- **Les intercepteurs de requêtes** (par exemple, filtres de suppression logique, politiques RLS) s'appliquent aux appels de constructeurs pris en charge via l'exécuteur dans le code Repository et DAL. Voir les [limites d'interception](/fr/docs/api/executor#limitations).
- **Les extensions de Repository** fournissent des méthodes telles que `repo.softDelete()` et `repo.restore()` et encapsulent les écritures du repository pour l'horodatage et la journalisation d'audit.

## Index des paquets {#package-index}

### Paquets principaux {#core-packages}

| Paquet                                        | Description                                                         | Taille du bundle |
| --------------------------------------------- | ------------------------------------------------------------------- | ---------------- |
| [@kysera/core](/fr/docs/api/core)             | Utilitaires principaux - erreurs, pagination, journalisation, types | ~8 KB            |
| [@kysera/executor](/fr/docs/api/executor)     | **Fondation** : couche d'exécution unifiée des plugins              | ~8 KB            |
| [@kysera/repository](/fr/docs/api/repository) | Modèle Repository avec validation                                   | ~22 KB           |
| [@kysera/dal](/fr/docs/api/dal)               | Couche d'accès aux données fonctionnelle (DAL)                      | ~4 KB            |

### Paquets d'infrastructure {#infrastructure-packages}

| Paquet                                        | Description                                                              | Taille du bundle |
| --------------------------------------------- | ------------------------------------------------------------------------ | ---------------- |
| [@kysera/infra](/fr/docs/api/infra)           | Bilans de santé, nouvelle tentative, disjoncteur, arrêt gracieux         | ~12 KB           |
| [@kysera/dialects](/fr/docs/api/dialects)     | Utilitaires spécifiques aux dialectes - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB           |
| [@kysera/debug](/fr/docs/api/debug)           | Journalisation des requêtes, profilage, formatage SQL                    | ~5 KB            |
| [@kysera/testing](/fr/docs/api/testing)       | Utilitaires de test et fabriques (factories)                             | ~6 KB            |
| [@kysera/migrations](/fr/docs/api/migrations) | Système de migration de base de données                                  | ~12 KB           |

### Paquets de plugins {#plugin-packages}

| Paquet                                          | Description                                              | Taille du bundle |
| ----------------------------------------------- | -------------------------------------------------------- | ---------------- |
| [@kysera/soft-delete](/fr/docs/api/soft-delete) | Fonctionnalité de suppression logique (soft delete)      | ~4 KB            |
| [@kysera/timestamps](/fr/docs/api/timestamps)   | Gestion automatique des horodatages                      | ~4 KB            |
| [@kysera/audit](/fr/docs/api/audit)             | Journalisation d'audit complète                          | ~12 KB           |
| [@kysera/rls](/fr/docs/api/rls)                 | Sécurité au niveau des lignes (RLS) pour le multi-tenant | ~53 KB           |

## @kysera/core {#kyseracore}

Utilitaires principaux incluant la gestion des erreurs, la pagination et la journalisation.

| Module                                     | Description                              |
| ------------------------------------------ | ---------------------------------------- |
| [Erreurs](/fr/docs/api/core/errors)        | Analyse d'erreurs multi-bases de données |
| [Pagination](/fr/docs/api/core/pagination) | Pagination par décalage et par curseur   |
| [Logger](/fr/docs/api/core/logger)         | Interface de journalisation configurable |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Dépendances des paquets {#package-dependencies}

Comprendre la hiérarchie des dépendances vous aide à choisir les bons paquets. Les flèches pleines représentent les dépendances d'exécution ; les flèches en pointillés représentent les dépendances paires (peer dependencies) ou les imports de types uniquement :

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Les quatre paquets de plugins dépendent de `@kysera/core` à l'exécution et déclarent `@kysera/executor` comme dépendance paire requise pour l'interface `Plugin` ; `@kysera/audit`, `@kysera/rls` et `@kysera/timestamps` déclarent également `@kysera/repository` comme dépendance paire pour leurs extensions de repository. Dans la couche infrastructure, chaque paquet dépend de `@kysera/core`, et `@kysera/testing` déclare en plus `@kysera/executor` et `better-sqlite3` comme dépendances paires.

:::note
`@kysera/core` répertorie `@kysera/executor` dans ses `dependencies` npm, mais n'en importe que les types — aucun code d'exécution de l'exécuteur n'est inclus dans les bundles principaux.
:::

**Capacités des plugins :**

| Fonctionnalité du plugin                      | Compatible avec Repository | Compatible avec DAL      |
| --------------------------------------------- | -------------------------- | ------------------------ |
| Intercepteurs de requêtes (`interceptQuery`)  | ✅ Oui                     | ✅ Oui (via l'exécuteur) |
| Extensions de Repository (`extendRepository`) | ✅ Oui                     | ❌ Non                   |

**Exemples :**

- `@kysera/soft-delete` : le filtrage automatique fonctionne dans les deux ; la méthode `repo.softDelete()` uniquement dans Repository
- `@kysera/rls` : les politiques RLS fonctionnent dans les deux ; les méthodes de validation uniquement dans Repository
- `@kysera/timestamps` : Repository uniquement (aucune interception de requête nécessaire)
- `@kysera/audit` : Repository uniquement (aucune interception de requête nécessaire)

## @kysera/executor {#kyseraexecutor}

**Paquet fondamental** - Couche d'exécution unifiée permettant aux plugins de fonctionner avec les modèles Repository et DAL. [Documentation complète →](/fr/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Concept clé :** Encapsule les instances Kysely avec l'interception de plugins, permettant une modification automatique des requêtes (filtrage, politiques) avant exécution tout en conservant un typage complet.

**Fonctionnalités clés :**

- Aucun surcoût lorsqu'aucun plugin intercepteur n'est enregistré
- Validation automatique des plugins (conflits, dépendances, dépendances circulaires)
- Propagation des transactions - les plugins fonctionnent automatiquement dans les transactions
- Priorité des plugins et résolution des dépendances
- `getRawDb()` pour contourner les intercepteurs si nécessaire

**Exemple rapide :**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Implémentation typée du modèle Repository avec prise en charge complète des plugins. [Documentation complète →](/fr/docs/api/repository)

| Module                                             | Description                           |
| -------------------------------------------------- | ------------------------------------- |
| [Factory](/fr/docs/api/repository/factory)       | Fonctions de fabrique de repositories |
| [Validation](/fr/docs/api/repository/validation) | Utilitaires de validation             |
| [Types](/fr/docs/api/repository/types)           | Définitions de types                  |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Intégration des plugins :** Utilise `@kysera/executor` en interne, prenant en charge à la fois les intercepteurs de requêtes (`interceptQuery`) et les extensions de repository (`extendRepository`).

## @kysera/dal {#kyseradal}

Couche d'accès aux données fonctionnelle pour des requêtes composables avec prise en charge des intercepteurs de requêtes via `KyseraExecutor`. [Documentation complète →](/fr/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Intégration des plugins :** Fonctionne avec `@kysera/executor` pour prendre en charge les plugins intercepteurs de requêtes (soft-delete, RLS, etc.). Les plugins d'extension de repository ne sont pas disponibles dans la DAL.

## @kysera/dialects {#kyseradialects}

Utilitaires spécifiques aux dialectes pour PostgreSQL, MySQL, SQLite et MSSQL. [Documentation complète →](/fr/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Concept clé :** Fournit une interface d'adaptateur unifiée pour les opérations spécifiques à chaque dialecte, permettant d'écrire du code portable fonctionnant sur PostgreSQL, MySQL, SQLite et MSSQL.

**Fonctionnalités clés :**

- Interface d'adaptateur unifiée pour tous les dialectes pris en charge
- Analyse et construction d'URL de connexion
- Introspection de base de données (tableExists, getTableColumns, getTables)
- Détection d'erreurs (contraintes d'unicité, de clé étrangère, non-nulles)
- Assistants SQL spécifiques aux dialectes (escapeIdentifier, getCurrentTimestamp, formatDate)
- Utilitaires de test (truncateAllTables, getDatabaseSize)

**Exemple rapide :**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Utilitaires d'infrastructure pour les applications en production.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Utilitaires de débogage et de profilage.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Utilitaires de test pour les applications Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Système de migration de base de données.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Paquets de plugins {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Marquer les enregistrements comme supprimés sans les retirer de la base.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Gestion automatique des horodatages.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Journalisation d'audit complète.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Sécurité au niveau des lignes (Row-Level Security) pour les applications multi-tenants.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Référence rapide {#quick-reference}

### Créer un Repository {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Les schémas Zod bruts ne satisfont pas l'interface `ValidationSchema` attendue par `schemas` — enveloppez-les avec `zodAdapter()` (ou `valibotAdapter()` / `typeboxAdapter()` pour les autres validateurs).

### Utiliser des plugins (approche unifiée) {#using-plugins-unified-approach}

Avec la couche d'exécution unifiée, créez un exécuteur avec des plugins qui fonctionnent à la fois avec Repository et DAL :

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Points clés :**

- **Plugins intercepteurs de requêtes** (soft-delete, RLS) → Ajouter à l'exécuteur
- **Plugins d'extension de repository** (timestamps, audit) → Ajouter à `createORM` (conteneur de plugins)
- Les deux modèles partagent les mêmes intercepteurs de requêtes pour un comportement cohérent
- `createORM` est un conteneur de plugins / gestionnaire de repositories, et non un ORM traditionnel

### Gestion des erreurs {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Bilans de santé {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Pagination {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Transactions avec des plugins {#transactions-with-plugins}

Utilisez le handle de transaction pour chaque écriture et le contexte du callback pour chaque lecture DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Compatibilité des versions {#version-compatibility}

| Paquet | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Les 13 bibliothèques | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` dépendance d'exécution | `>=22.18.0` | `>=1.0` |

L'espace de travail utilise Kysely 0.29.10. Zod `^4.3.6` est requis par `@kysera/migrations` et optionnel pour `@kysera/repository`. Consultez [Node.js, Bun et Deno](/fr/docs/guides/runtimes) pour la matrice de test des pilotes et environnements d'exécution.
## Prise en charge des bases de données {#database-support}

Ce tableau récapitule les fonctionnalités des bases de données. La prise en charge varie selon les helpers. En particulier, les [helpers d'upsert du repository](/fr/docs/api/repository#upsert-helpers) requièrent une cible `ON CONFLICT` explicite, et le repository ne traduit pas `RETURNING` en `OUTPUT` pour SQL Server.

| Fonctionnalité                | PostgreSQL           | MySQL             | SQLite            | MSSQL             |
| ----------------------------- | -------------------- | ----------------- | ----------------- | ----------------- |
| Clause RETURNING              | Native               | Émulée            | Native            | OUTPUT            |
| Colonnes JSONB                | Natives              | Type JSON         | TEXT              | NVARCHAR          |
| Index partiels                | Pris en charge       | Limités           | Pris en charge    | Filtrés           |
| Sécurité au niveau des lignes | Native + Applicative | Niveau applicatif | Niveau applicatif | Niveau applicatif |
| Type booléen                  | true/false           | 1/0               | 1/0               | BIT (1/0)         |
| Pagination                    | LIMIT/OFFSET         | LIMIT/OFFSET      | LIMIT/OFFSET      | OFFSET/FETCH      |
