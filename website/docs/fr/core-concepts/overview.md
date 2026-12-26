---
title: "Vue d'ensemble"
description: "Concepts fondamentaux et architecture de Kysera"
slug: "/fr/docs/core-concepts/overview"
locale: "fr"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Vue d'ensemble des concepts fondamentaux {#core-concepts-overview}


Kysera est une **boîte à outils d'accès aux données sûre au niveau des types** bâtie sur une architecture en couches qui vous permet de n'utiliser que ce dont vous avez besoin tout en conservant une sûreté de typage complète et un niveau prêt pour la production.

:::info{title="Ce que Kysera n'est PAS"}
Kysera n'est **pas un ORM traditionnel**. Il ne propose pas :

- De mapping d'entités ou de pattern Active Record
- D'Unit of Work ou d'Identity Map
- De chargement paresseux (lazy loading) ou de chargement automatique des relations
- De gestion d'état cachée ou de suivi des modifications (change tracking)

À la place, Kysera fournit des patterns légers (Repository, DAL) et des plugins au-dessus du constructeur de requêtes de Kysely.
:::

## Architecture en couches {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Les couches sont des niveaux d'adoption et non des dépendances de paquets — chacune est optionnelle, et les paquets d'infrastructure se placent à côté de la pile plutôt qu'à l'intérieur (rien d'autre ne dépend d'eux). Consultez [Architecture](/fr/docs/core-concepts/architecture) pour le véritable graphe de dépendances.

### Couche 0 : Fondation Kysely {#layer-0-kysely-foundation}

Vous pouvez utiliser Kysely directement sans aucun wrapper Kysera :

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Couche 1 : Utilitaires de base {#layer-1-core-utilities}

Le paquet minimal de base (~8 Ko) fournit les utilitaires essentiels :

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Couche 2 : Couche de fondation - Exécution unifiée {#layer-2-foundation-layer---unified-execution}

Le paquet `@kysera/executor` est la **fondation** du système de plugins de Kysera, offrant un wrapper autour de Kysely prenant en charge les plugins :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Fonctionnalités clés :**

- **Interception de requêtes** - Les plugins peuvent modifier les requêtes avant leur exécution
- **Zéro surcharge** - Aucune pénalité de performance lorsqu'aucun plugin d'interception n'est enregistré
- **Sûreté de typage** - Prise en charge complète de TypeScript avec préservation des types Kysely
- **Propagation dans les transactions** - Les plugins fonctionnent automatiquement dans les transactions
- **Validation des plugins** - Détecte les conflits, les dépendances manquantes et les dépendances circulaires

**Pourquoi `@kysera/executor` est la fondation :**

- **Active le système de plugins unifié** - Les plugins fonctionnent avec les patterns Repository et DAL
- **Interception de requêtes** - Filtrage automatique (soft-delete, RLS) sans modification du code
- **Dépendances minimales** - Paquet ciblé dont dépendent à la fois `@kysera/dal` et `@kysera/repository`
- **Propagation dans les transactions** - Les plugins fonctionnent automatiquement dans les transactions imbriquées

### Couche 1.5 : Infrastructure (optionnelle) {#layer-15-infrastructure-opt-in}

Ajoutez des utilitaires de production depuis des paquets séparés :

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Couche 3 : Accès aux données {#layer-3-data-access}

Choisissez votre style d'accès aux données :

**Pattern Repository** - CRUD structuré avec validation et **prise en charge complète des plugins** :

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**DAL fonctionnelle** - Requêtes à types inférés avec **prise en charge des intercepteurs de requêtes** via `KyseraExecutor` :

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Choisir entre Repository et DAL"}
Les deux patterns prennent désormais en charge les plugins d'interception de requêtes via `@kysera/executor` :

- **Repository** : Intercepteurs de requêtes + méthodes d'extension (par ex., `repo.softDelete()`)
- **DAL avec KyseraExecutor** : Intercepteurs de requêtes uniquement (filtrage automatique)
- **DAL sans KyseraExecutor** : Aucune prise en charge des plugins (tout est manuel)

Utilisez **Repository** lorsque vous avez besoin de méthodes d'extension et de validation.
Utilisez **DAL avec KyseraExecutor** lorsque vous avez besoin du filtrage par plugins sans la surcharge du Repository.
Consultez le [Guide Repository vs DAL](/fr/docs/guides/dal-vs-repository) pour une comparaison détaillée.
:::

### Couche 4 : Plugins {#layer-4-plugins}

Étendez les fonctionnalités des repositories avec des plugins :

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Concepts clés {#key-concepts}

### Couche d'exécution unifiée {#unified-execution-layer}

Le paquet `@kysera/executor` fournit `KyseraExecutor`, un wrapper autour de Kysely prenant en charge les plugins :

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Cela permet :

1. **L'interception par plugins** - Modifier les requêtes avant leur exécution
2. **La propagation dans les transactions** - Les plugins fonctionnent automatiquement dans les transactions
3. **Un système de plugins unifié** - Les mêmes plugins fonctionnent avec les patterns Repository et DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Types de plugins :**

- **Intercepteurs de requêtes** (`interceptQuery`) - Fonctionnent avec Repository et DAL
- **Extensions de Repository** (`extendRepository`) - Fonctionnent uniquement avec Repository

### Pattern Executor (hérité) {#executor-pattern-legacy}

Le type `Executor` permet aux fabriques (factories) de fonctionner aussi bien avec `Kysely` qu'avec `Transaction` :

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Ce pattern est désormais enrichi par `KyseraExecutor`, qui l'étend avec la prise en charge des plugins :

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Validation intelligente {#smart-validation}

Kysera adopte une stratégie de validation intelligente pour des performances optimales :

- **Validation en entrée** : Toujours activée (valide les données utilisateur)
- **Validation en sortie** : Configurable (développement vs production)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Mappage des types {#type-mapping}

Kysera maintient une sûreté de typage complète grâce à un système de types à trois couches :

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Pour aller plus loin {#whats-next}

- [Architecture](/fr/docs/core-concepts/architecture) - Plongée approfondie dans l'architecture
- [Pattern Repository](/fr/docs/core-concepts/repository-pattern) - Découvrir les repositories
- [Repository vs DAL](/fr/docs/guides/dal-vs-repository) - Choisir le bon pattern d'accès aux données
- [Transactions](/fr/docs/core-concepts/transactions) - Gestion des transactions
- [Validation](/fr/docs/core-concepts/validation) - Stratégies de validation
- [Gestion des erreurs](/fr/docs/core-concepts/error-handling) - Types d'erreurs et analyse
