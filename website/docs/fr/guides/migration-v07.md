---
title: "Guide de migration v0.6 → v0.7"
description: "Mise à niveau de Kysera v0.6 vers v0.7"
slug: "/fr/docs/guides/migration-v07"
locale: "fr"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Guide de migration : v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Ce guide couvre la migration de Kysera v0.6 vers la v0.7, qui introduit la **couche d'exécution unifiée** — une amélioration architecturale majeure permettant aux plugins de fonctionner de manière transparente avec les patrons Repository et DAL.

## Vue d'ensemble {#overview}

La **version 0.7** est une version majeure qui introduit :

- **@kysera/executor** - Nouveau paquet de base pour l'exécution de requêtes avec prise en charge des plugins
- **Système de plugins unifié** - Les plugins fonctionnent désormais avec les patrons Repository et DAL
- **Support de MSSQL (SQL Server)** - Prise en charge complète de Microsoft SQL Server
- **Pagination adaptée au dialecte** - Pagination optimisée pour chaque dialecte de base de données
- **Architecture de plugins améliorée** - Meilleures performances et plus grande flexibilité

:::tip{title="Aucun changement cassant pour la plupart des utilisateurs"}
Si vous utilisez Repository ou DAL sans plugins, **aucune modification de code n'est requise**. L'API de la v0.7 est rétrocompatible. Ce guide s'adresse principalement aux utilisateurs souhaitant tirer parti des nouvelles fonctionnalités liées aux plugins.
:::

## Nouveautés de la v0.7 {#whats-new-in-v07}

### 1. Couche d'exécution unifiée (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Le changement le plus important de la v0.7 est l'introduction de `@kysera/executor`, un nouveau paquet de base qui s'intercale entre Kysely et votre couche d'accès aux données :

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

Dans la v0.6, chaque patron communiquait directement avec Kysely, de sorte que le comportement des plugins résidait (et s'arrêtait) à l'intérieur de Repository. Dans la v0.7, les deux patrons partagent un même exécuteur, qui applique la même interception par les plugins à chaque requête, quel que soit le patron qui l'a émise.

**Avantages clés :**

- **Système de plugins unique** - Écrivez vos plugins une seule fois et utilisez-les avec Repository comme avec DAL
- **Surcoût nul** - Aucun impact sur les performances lorsqu'aucun plugin n'est actif
- **Sûreté de typage** - Prise en charge complète de TypeScript avec préservation des types Kysely
- **Propagation des transactions** - Les plugins fonctionnent automatiquement au sein des transactions

### 2. Améliorations du système de plugins {#2-plugin-system-improvements}

**Architecture de plugins v0.6 :**
- Les intercepteurs de requêtes ne fonctionnaient qu'avec le patron Repository
- DAL ne prenait pas en charge les plugins
- Chaque patron disposait de son propre mécanisme de chargement des plugins

**Architecture de plugins v0.7 :**
- `createExecutor` fournit une interception unifiée des plugins
- Repository et DAL peuvent tous deux utiliser des plugins d'interception de requêtes
- Repository prend en charge en plus les plugins d'extension (restore(), softDelete(), etc.)
- Comportement cohérent des plugins sur tous les patrons

### 3. Support de MSSQL (SQL Server) {#3-mssql-sql-server-support}

La prise en charge complète de Microsoft SQL Server a été ajoutée :

- Pagination spécifique à MSSQL utilisant `OFFSET/FETCH NEXT`
- Pagination par curseur avec optimisation par la clause `TOP`
- Détection appropriée du dialecte et génération SQL adaptée
- Toutes les fonctions de pagination acceptent le paramètre optionnel `dialect: 'mssql'`

### 4. Pagination adaptée au dialecte {#4-dialect-aware-pagination}

Les fonctions de pagination sont désormais optimisées pour chaque base de données :

| Base de données | Pagination par offset | Pagination par curseur |
| --------------- | --------------------- | ---------------------- |
| PostgreSQL      | `LIMIT/OFFSET`        | Clauses WHERE standard |
| MySQL           | `LIMIT/OFFSET`        | Clauses WHERE standard |
| SQLite          | `LIMIT/OFFSET`        | Clauses WHERE standard |
| MSSQL           | `OFFSET/FETCH NEXT`   | Clause `TOP`           |

## Changements cassants {#breaking-changes}

:::warning{title="Changements cassants"}
Bien que la v0.7 soit majoritairement rétrocompatible, certains changements cassants sont à prendre en compte.
:::

### 1. Dépendances des paquets {#1-package-dependencies}

`@kysera/executor` constitue désormais le socle du système de plugins :

- `@kysera/repository` et `@kysera/dal` l'incluent comme **dépendance standard** — il est installé automatiquement avec eux
- Les paquets de plugins (`@kysera/soft-delete`, `@kysera/rls`, etc.) le déclarent comme **dépendance paire (peer dependency)**

**Action requise :** Ajoutez `@kysera/executor` explicitement uniquement si vous importez des éléments directement depuis ce paquet (par ex. `createExecutor`), ou si votre gestionnaire de paquets n'installe pas automatiquement les dépendances paires :

```bash
pnpm add @kysera/executor
```

### 2. Changements dans l'architecture des plugins {#2-plugin-architecture-changes}

**v0.6 :** Les plugins étaient passés directement à `createORM()` ou aux fabriques de repositories.

**v0.7 :** Les plugins sont d'abord chargés via `createExecutor()`, puis l'exécuteur est passé à `createORM()`.

**Avant (v0.6) :**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Après (v0.7) :**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="API simplifiée"}
En réalité, dans la v0.7, `createORM()` accepte toujours les plugins par commodité ! Les deux approches fonctionnent :

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Utilisez l'**Approche 2** si vous utilisez à la fois les patrons Repository et DAL avec des plugins partagés.
:::

### 3. Prise en charge des plugins dans DAL {#3-dal-plugin-support}

**v0.6 :** Les requêtes DAL n'avaient **aucun support des plugins**. Tout filtrage était manuel.

**v0.7 :** Les requêtes DAL prennent en charge les plugins via `createExecutor()`.

**Avant (v0.6) - Filtrage manuel :**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Après (v0.7) - Filtrage automatique :**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. La pagination MSSQL nécessite ORDER BY {#4-mssql-pagination-requires-order-by}

La syntaxe `OFFSET/FETCH NEXT` de MSSQL **nécessite** une clause `ORDER BY` :

**Avant (v0.6) - Pouvait fonctionner sans ORDER BY :**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Après (v0.7) - MSSQL nécessite ORDER BY :**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Spécification du dialecte"}
Le paramètre `dialect` n'est **pas** détecté automatiquement — `paginate` et `paginateCursor` génèrent du SQL `LIMIT/OFFSET` standard sauf si vous le passez explicitement. PostgreSQL, MySQL et SQLite fonctionnent sans ce paramètre ; sous MSSQL, vous devez passer `dialect: 'mssql'`. Pour le déduire à l'exécution, utilisez `detectDialect(db)` depuis `@kysera/core`.
:::

## Étapes de migration {#migration-steps}

### Étape 1 : Mettre à jour les dépendances {#step-1-update-dependencies}

Mettez à jour tous les paquets Kysera vers la v0.7.x :

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Nouveauté v0.7 :**
- `@kysera/executor` est désormais requis si vous utilisez des plugins

### Étape 2 : Mettre à jour les imports {#step-2-update-imports}

Aucune modification d'import n'est nécessaire pour un usage basique. Si vous utilisez des plugins, vous souhaiterez peut-être importer `createExecutor` :

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Étape 3 : Mettre à jour le patron Repository (si vous utilisez des plugins) {#step-3-update-repository-pattern-if-using-plugins}

Si vous utilisez le patron Repository avec des plugins :

**Avant (v0.6) :**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Après (v0.7) - Option 1 (rétrocompatible) :**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Après (v0.7) - Option 2 (recommandée pour DAL + Repository) :**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Pourquoi l'Option 2 ?** Si vous utilisez à la fois les patrons Repository et DAL, l'Option 2 vous permet de **partager le même exécuteur et les mêmes plugins** entre les deux patrons.

### Étape 4 : Mettre à jour le patron DAL (NOUVELLE prise en charge des plugins) {#step-4-update-dal-pattern-new-plugin-support}

Le patron DAL prend désormais en charge les plugins via `createExecutor` :

**Avant (v0.6) - Sans plugins :**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Après (v0.7) - Avec plugins :**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Les transactions fonctionnent également :**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Étape 5 : Mettre à jour la pagination pour MSSQL (le cas échéant) {#step-5-update-pagination-for-mssql-if-applicable}

Si vous utilisez MSSQL, assurez-vous que toutes vos requêtes de pagination par offset incluent une clause `ORDER BY` :

**Avant (v0.6) :**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Après (v0.7) - MSSQL nécessite ORDER BY :**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Pagination par curseur (optimisée pour MSSQL) :**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Étape 6 : Mettre à jour les tests {#step-6-update-tests}

Si vous testez avec des plugins, mettez à jour la configuration de vos tests :

**Avant (v0.6) :**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Après (v0.7) :**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Nettoyage des ressources"}
Appelez toujours `destroyExecutor(executor)` dans vos tests ou lors de l'arrêt de l'application pour libérer les ressources des plugins (connexions, minuteurs, etc.). `executor.destroy()` détruit uniquement l'instance Kysely sous-jacente — il n'exécute **pas** les hooks `onDestroy` des plugins.
:::

## Nouvelles fonctionnalités de la v0.7 {#new-features-in-v07}

### 1. Patron CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Vous pouvez désormais utiliser les patrons Repository et DAL dans la même application avec des **plugins partagés** :

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Avantages :**
- Repository pour les écritures (avec des méthodes d'extension comme `softDelete()`, `restore()`)
- DAL pour les lectures complexes (meilleure inférence de types, surcoût réduit)
- Plugins partagés entre les deux patrons
- Transaction unique couvrant les deux patrons

### 2. Configuration de l'exécuteur {#2-executor-configuration}

Configurez le comportement des plugins à l'exécution :

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Hooks de cycle de vie des plugins {#3-plugin-lifecycle-hooks}

Les plugins prennent désormais en charge les hooks de cycle de vie `onInit` et `onDestroy` :

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Validation des plugins {#4-plugin-validation}

La validation automatique des plugins détecte les conflits et les dépendances manquantes :

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Vérifications effectuées :**
- Noms de plugins en double
- Dépendances manquantes
- Plugins en conflit
- Dépendances circulaires

### 5. Accès brut à la base de données {#5-raw-database-access}

Contournez les intercepteurs de plugins lorsque cela est nécessaire :

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Cas d'utilisation :**
- Opérations d'administration nécessitant un accès complet à la base de données
- Requêtes internes des plugins (pour éviter un double filtrage)
- Requêtes critiques en matière de performances

### 6. Tests multi-bases de données {#6-multi-database-testing}

Lors de la vérification d'une migration sur la copie locale actuelle de Kysera, exécutez la suite multi-bases de données sur des services jetables. La commande racine délègue à `xec test-docker`. Docker Compose fournit PostgreSQL et MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Si la CI provisionne déjà des services de test dédiés, configurez les hôtes et les ports, attendez que les services soient prêts et exécutez la suite directement.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Avis de dépréciation {#deprecation-notices}

### 1. Instance Kysely directe avec des plugins (dépréciation douce) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Ce qui est déprécié :**
Passer des instances Kysely brutes à Repository ou DAL lors de l'utilisation de plugins.

**Comportement actuel (v0.7) :**
Fonctionne toujours, mais les plugins n'intercepteront pas les requêtes dans DAL.

**Approche recommandée :**
Utilisez `createExecutor()` pour bénéficier de la prise en charge des plugins :

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Calendrier :**
- v0.7 : Dépréciation douce (avertissement dans la documentation)
- v0.8 : Avertissement de dépréciation dans la console
- v1.0 : Pourrait exiger un exécuteur pour les plugins

### 2. Fonctions utilitaires dans @kysera/dialects (dépréciation douce) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Ce qui est déprécié :**
Les fonctions utilitaires telles que `tableExists(db, table, dialect)`.

**Approche recommandée :**
Utilisez le patron adaptateur :

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Calendrier :**
- v0.7 : Dépréciation douce (recommandation dans la documentation)
- Versions futures : Pourraient être supprimées au profit du patron adaptateur

## Dépannage {#troubleshooting}

### Problème : « Cannot find module '@kysera/executor' » {#issue-cannot-find-module-kyseraexecutor}

**Cause :** Dépendance paire (peer dependency) manquante.

**Solution :** Installez `@kysera/executor` :

```bash
pnpm add @kysera/executor
```

### Problème : « MSSQL requires ORDER BY for offset pagination » {#issue-mssql-requires-order-by-for-offset-pagination}

**Cause :** La syntaxe `OFFSET/FETCH NEXT` de MSSQL nécessite une clause ORDER BY.

**Solution :** Ajoutez `.orderBy()` à votre requête :

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Problème : Les plugins ne s'appliquent pas aux requêtes DAL {#issue-plugins-not-applying-in-dal-queries}

**Cause :** Passage d'une instance Kysely brute au lieu d'un exécuteur.

**Solution :** Créez un exécuteur et passez-le aux requêtes DAL :

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problème : Fuite mémoire dans les tests {#issue-memory-leak-in-tests}

**Cause :** L'exécuteur n'est pas détruit après les tests.

**Solution :** Appelez `destroyExecutor(executor)` lors du nettoyage :

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Problème : Erreurs de type après la mise à niveau {#issue-type-errors-after-upgrade}

**Cause :** Définitions de types obsolètes.

**Solution :** Videz les caches et recompilez :

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Considérations sur les performances {#performance-considerations}

### Aucun surcoût sans plugins {#zero-overhead-when-no-plugins}

L'exécuteur n'introduit **aucun surcoût** lorsqu'aucun plugin n'est enregistré ou lorsque les plugins n'utilisent pas d'intercepteurs :

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Surcoût de l'interception par les plugins {#plugin-interception-overhead}

Résultats des benchmarks (par rapport à Kysely standard) :

| Scénario                     | Surcoût  |
| ---------------------------- | -------- |
| Kysely standard              | 1.0x     |
| Exécuteur sans plugins       | ~1.0x    |
| Exécuteur avec 1 plugin      | ~1.1x    |
| Exécuteur avec 3 plugins     | ~1.2x    |
| Exécuteur avec 5 plugins     | ~1.3x    |

**Optimisation :** Utilisez des plugins spécifiques uniquement là où c'est nécessaire, et non globalement.

### Performances des transactions {#transaction-performance}

Les transactions héritent des plugins avec un surcoût minimal :

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Mises à jour des tests {#testing-updates}

### Tests multi-bases de données {#multi-database-testing}

Pour inclure le support expérimental de SQL Server aux côtés de PostgreSQL et MySQL dans
le dépôt Kysera actuel, utilisez la même [configuration Docker](/fr/docs/guides/multi-database#docker-setup)
avec `--mssql`. Xec gère le démarrage, l'exécution des tests et le nettoyage.

```bash
pnpm test:docker --mssql
```

### Utilitaires de test {#test-utilities}

Nouveaux utilitaires de test dans la v0.7 :

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Prochaines étapes {#next-steps}

Après la migration vers la v0.7 :

1. **Consulter la documentation de l'exécuteur :** [Référence de l'API](/fr/docs/api/executor)
2. **Explorer les fonctionnalités des plugins :** [Présentation des plugins](/fr/docs/plugins/overview)
3. **Revoir les bonnes pratiques :** [Guide des bonnes pratiques](/fr/docs/guides/best-practices)
4. **Essayer le patron CQRS-lite :** [Guide Repository vs DAL](/fr/docs/guides/dal-vs-repository)
5. **Vérifier le support de MSSQL :** [API des dialectes](/fr/docs/api/dialects)

## Obtenir de l'aide {#getting-help}

Si vous rencontrez des problèmes lors de la migration :

- **Documentation :** Consultez la [Référence de l'API](/fr/docs/api/overview)
- **GitHub Issues :** [Signaler un bug ou poser une question](https://github.com/kysera-dev/kysera/issues)

## Voir aussi {#see-also}

- [API de l'exécuteur](/fr/docs/api/executor) - Référence complète de l'exécuteur
- [API Repository](/fr/docs/api/repository) - Référence du patron Repository
- [API DAL](/fr/docs/api/dal) - Référence de la DAL fonctionnelle
- [Bonnes pratiques](/fr/docs/guides/best-practices) - Patrons pour la production
- [Repository vs DAL](/fr/docs/guides/dal-vs-repository) - Comparaison des patrons
- [Guide de pagination](/fr/docs/guides/pagination) - Support de la pagination MSSQL
- [API des dialectes](/fr/docs/api/dialects) - Support multi-bases de données
