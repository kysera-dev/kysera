---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Référence de l'API du plugin de suppression logique"
slug: "/fr/docs/api/soft-delete"
locale: "fr"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin de suppression logique pour Kysera - Marquez des enregistrements comme supprimés sans les retirer définitivement de la base de données.

## Installation {#installation}

```bash
npm install @kysera/soft-delete
```

## Aperçu {#overview}

| Métrique               | Valeur                                             |
| ---------------------- | -------------------------------------------------- |
| **Taille du bundle**   | ~4 Ko (minifié)                                    |
| **Dépendances**        | @kysera/core                                       |
| **Dépendances paires** | @kysera/executor, kysely >=0.29.0, zod (optionnel) |

## Exportations {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Export séparé"}
`SoftDeleteOptionsSchema` et `SoftDeleteOptionsSchemaType` ne sont **pas** exportés depuis la racine du paquet. Importez-les depuis `@kysera/soft-delete/schema` — cela permet de garder Zod en dépendance optionnelle.
:::

## Architecture {#architecture}

Le plugin de suppression logique utilise la **couche d'exécution unifiée** (`@kysera/executor`) pour fonctionner avec les patterns **Repository** et **DAL** :

- **Interface Plugin** : implémente l'interface standard `Plugin` de `@kysera/executor`
- **Interception de requêtes** : utilise le hook `interceptQuery()` pour filtrer les enregistrements supprimés logiquement des requêtes SELECT et restreindre la portée des lignes des instructions UPDATE/DELETE
- **Extensions de Repository** : utilise le hook `extendRepository()` pour ajouter des méthodes de suppression logique aux repositories
- **Désactivation ciblée** : utilise le canal `withPluginMetadata()` de l'executor lorsqu'une requête doit voir les lignes supprimées logiquement, tout en maintenant tous les autres plugins actifs

### Fonctionnement {#how-it-works}

1. L'executor encapsule Kysely avec un Proxy qui intercepte les appels `.selectFrom()`, `.updateTable()` et `.deleteFrom()`
2. Lorsqu'une requête est construite, la méthode `interceptQuery()` du plugin est appelée
3. Le plugin ajoute `WHERE deleted_at IS NULL` au constructeur de requêtes — filtrant les résultats SELECT et restreignant la portée des lignes UPDATE/DELETE
4. La requête filtrée est exécutée
5. Cela fonctionne automatiquement dans **les deux patterns Repository et DAL**

## softDeletePlugin {#softdeleteplugin}

Crée une instance du plugin de suppression logique.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Exemples de configuration {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Pattern Repository {#repository-pattern}

Lorsqu'il est utilisé avec `@kysera/repository`, le plugin étend les repositories avec des méthodes supplémentaires.

### Configuration avec Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Interface SoftDeleteMethods {#softdeletemethods-interface}

Les repositories sont étendus avec les méthodes suivantes :

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Supprime logiquement un enregistrement en définissant l'horodatage `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Paramètres :**

- `id` - Clé primaire de l'enregistrement

**Retourne :** L'enregistrement supprimé logiquement avec `deleted_at` défini

**Lève :** `NotFoundError` si l'enregistrement n'existe pas

**Exemple :**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Restaure un enregistrement supprimé logiquement en effaçant l'horodatage `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Paramètres :**

- `id` - Clé primaire de l'enregistrement

**Retourne :** L'enregistrement restauré avec `deleted_at` défini à null

**Lève :**

- `NotFoundError` si l'enregistrement n'existe pas
- `RecordNotDeletedError` si l'enregistrement existe mais n'est pas supprimé logiquement
- `SoftDeleteError` si l'enregistrement disparaît pendant la restauration (condition de course)

Ces trois classes d'erreur sont exportées depuis `@kysera/core`.

**Exemple :**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Supprime définitivement un enregistrement de la base de données (contourne la suppression logique).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Paramètres :**

- `id` - Clé primaire de l'enregistrement

**Exemple :**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Recherche un enregistrement par ID en incluant les enregistrements supprimés logiquement.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Paramètres :**

- `id` - Clé primaire de l'enregistrement

**Retourne :** L'enregistrement ou `null` s'il est introuvable

**Exemple :**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Recherche tous les enregistrements, y compris ceux supprimés logiquement.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Retourne :** Un tableau de tous les enregistrements, y compris ceux supprimés logiquement

**Exemple :**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Recherche uniquement les enregistrements supprimés logiquement.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Retourne :** Un tableau contenant uniquement les enregistrements supprimés logiquement

**Exemple :**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Supprime logiquement plusieurs enregistrements en une seule requête (opération par lots).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Paramètres :**

- `ids` - Tableau de clés primaires

**Retourne :** Un tableau des enregistrements supprimés logiquement

**Remarque :** Si certains ID sont introuvables, un avertissement est journalisé et des résultats partiels sont retournés. L'opération ne lève pas d'erreur pour les enregistrements manquants -- les appelants peuvent vérifier la longueur du tableau retourné pour détecter les enregistrements manquants.

**Exemple :**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Restaure plusieurs enregistrements supprimés logiquement en une seule requête (opération par lots).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Paramètres :**

- `ids` - Tableau de clés primaires

**Retourne :** Un tableau des enregistrements restaurés

**Exemple :**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Supprime définitivement plusieurs enregistrements en une seule requête (opération par lots).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Paramètres :**

- `ids` - Tableau de clés primaires

**Exemple :**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Pattern DAL {#dal-pattern}

Le plugin fonctionne de manière transparente avec `@kysera/dal` via la couche d'exécution unifiée.

### Configuration avec DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Prise en charge des transactions (DAL) {#transaction-support-dal}

Les plugins sont automatiquement propagés aux transactions :

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Contournement des filtres (DAL) {#bypassing-filters-dal}

Pour inclure les lignes supprimées logiquement dans les requêtes DAL, dérivez un executor ciblé par métadonnées
avec `withPluginMetadata()` — seul le filtre de suppression logique est désactivé, et
tous les autres plugins (RLS, horodatages, ...) restent actifs :

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Évitez getRawDb() pour cet usage"}
`getRawDb()` contourne **tous** les intercepteurs de plugins, pas seulement la suppression logique. Avec
un plugin RLS installé, il supprime également le filtrage par locataire — provoquant une fuite de données
inter-locataires. Utilisez `withPluginMetadata()` pour les désactivations ciblées.
:::

## Pattern CQRS-lite {#cqrs-lite-pattern}

Combinez Repository (écritures) et DAL (lectures) avec des plugins partagés :

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Filtrage automatique des requêtes {#automatic-query-filtering}

Le plugin filtre automatiquement les enregistrements supprimés logiquement des requêtes SELECT :

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implémentation de l'interception des requêtes {#query-interception-implementation}

Le plugin utilise `interceptQuery()` issu de l'interface Plugin de `@kysera/executor` :

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Fonctionnement :**

1. `createExecutor` encapsule Kysely avec un Proxy
2. Lorsque `.selectFrom()`, `.updateTable()` ou `.deleteFrom()` est appelé, le hook `interceptQuery()` du plugin est invoqué
3. Le filtre `WHERE deleted_at IS NULL` est appliqué au constructeur de requêtes — filtrant les résultats SELECT et restreignant la portée des lignes UPDATE/DELETE
4. La requête modifiée est exécutée
5. Fonctionne automatiquement dans **les deux patterns Repository et DAL**

## Pattern de surcharge de méthodes {#method-override-pattern}

**IMPORTANT** : La suppression logique elle-même utilise le pattern **Method Override** — un `DELETE` n'est jamais converti silencieusement :

- ✅ **Les requêtes SELECT** sont automatiquement filtrées pour exclure les enregistrements supprimés logiquement
- ✅ **Les instructions UPDATE/DELETE** sont restreintes avec `deleted_at IS NULL` (les lignes supprimées logiquement sont intouchables)
- ❌ **Les opérations DELETE** ne sont PAS automatiquement converties en suppressions logiques
- ✅ Utilisez explicitement la méthode `softDelete()` au lieu de `delete()`
- ✅ Utilisez la méthode `hardDelete()` pour contourner la suppression logique et effectuer un véritable DELETE

Cette conception est intentionnelle par souci de simplicité et d'explicitation.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Prise en charge des transactions {#transaction-support}

Les opérations de suppression logique respectent les propriétés ACID et fonctionnent correctement avec les transactions.

### Transactions avec le pattern Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Transactions avec le pattern DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Pattern de suppression logique en cascade {#cascade-soft-delete-pattern}

Pour les entités associées, implémentez manuellement la suppression logique en cascade :

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Désactivation ciblée {#withpluginmetadata---scoped-opt-out}

Les méthodes d'extension qui doivent accéder aux lignes supprimées logiquement (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...) dérivent un executor ciblé par métadonnées
avec `withPluginMetadata()` de `@kysera/executor`. Seul le filtre de suppression logique
réagit à ces métadonnées ; tous les autres plugins restent actifs :

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Pourquoi ne pas utiliser getRawDb() ?"}
L'ancien mécanisme d'échappement `getRawDb()` contournait **tous** les plugins — combiné avec RLS,
`findAllWithDeleted()` exposait les lignes des autres locataires. `getRawDb()` reste
disponible pour les opérations internes véritablement dépourvues de plugins, mais les désactivations ciblées doivent utiliser
`withPluginMetadata()`.
:::

## Schéma de base de données {#database-schema}

Assurez-vous que vos tables disposent de la colonne `deleted_at` :

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Types TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Le second paramètre est votre type de repository de base — le résultat combine ses méthodes avec `SoftDeleteMethods<Entity>` :

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Type du schéma de base de données {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Type du plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Considérations de performance {#performance-considerations}

### Opérations par lots {#batch-operations}

Les opérations par lots utilisent des requêtes uniques efficaces :

| Enregistrements | Temps en boucle | Temps par lot | Accélération |
| --------------- | --------------- | ------------- | ------------ |
| 10              | 200ms           | 15ms          | 13x          |
| 100             | 2000ms          | 20ms          | 100x         |
| 1000            | 20000ms         | 50ms          | 400x         |

### Index partiel (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Performance des requêtes {#query-performance}

Le filtre de suppression logique ajoute une surcharge minimale :

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Bonnes pratiques {#best-practices}

### 1. Utiliser un champ deleted_at nullable {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Gérer la suppression en cascade {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Nettoyer les anciens enregistrements {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Combiner avec d'autres plugins {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Utiliser les méthodes explicites {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Gestion des erreurs {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Exemples complets {#complete-examples}

### Exemple avec le pattern Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Exemple avec le pattern DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Exemple avec CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Voir aussi {#see-also}

- [Guide du plugin Soft Delete](/fr/docs/plugins/soft-delete)
- [@kysera/executor](/fr/docs/api/executor) - Couche d'exécution unifiée
- [@kysera/repository](/fr/docs/api/repository) - Pattern Repository
- [@kysera/dal](/fr/docs/api/dal) - Couche d'accès aux données
- [@kysera/audit](/fr/docs/api/audit) - Journalisation d'audit
