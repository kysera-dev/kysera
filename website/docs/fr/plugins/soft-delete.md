---
title: "Suppression logique"
description: "Plugin de suppression logique pour Kysera"
slug: "/fr/docs/plugins/soft-delete"
locale: "fr"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin de suppression logique {#soft-delete-plugin}

Marquez des enregistrements comme supprimés sans les retirer définitivement de la base de données. Le filtrage de suppression logique fonctionne automatiquement avec les patterns **Repository** et **DAL** via la couche unifiée `@kysera/executor`.

## Installation {#installation}

```bash
npm install @kysera/soft-delete
```

## Démarrage rapide {#quick-start}

### Pattern Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Pattern DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Configuration {#configuration}

Toutes les options sont facultatives avec des valeurs par défaut adaptées :

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Exemples de configuration {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Extensions de Repository {#repository-extensions}

Le plugin ajoute les méthodes suivantes aux dépôts créés avec `@kysera/repository` :

### Opérations sur un enregistrement unique {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Méthode               | Description                                                                                                          | Retourne                              | Lève                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| `softDelete(id)`      | Définit `deleted_at` à l'heure actuelle (horodatage généré côté client, formaté selon le dialecte — pas SQL `CURRENT_TIMESTAMP`) | Enregistrement supprimé logiquement   | `NotFoundError` si l'enregistrement n'existe pas                                  |
| `restore(id)`         | Définit `deleted_at` à NULL                                                                                          | Enregistrement restauré               | `NotFoundError` si introuvable, `RecordNotDeletedError` s'il n'est pas supprimé   |
| `hardDelete(id)`      | Supprime définitivement l'enregistrement (véritable DELETE)                                                          | void                                  | N/A                                                                               |
| `findWithDeleted(id)` | Recherche par ID en incluant les enregistrements supprimés logiquement                                               | Enregistrement ou null                | N/A                                                                               |

### Opérations par lots {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Méthode               | Description                                                | Retourne                                          | Lève                                                                                         |
| --------------------- | ---------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `softDeleteMany(ids)` | Supprime logiquement plusieurs enregistrements             | Tableau d'enregistrements supprimés logiquement   | Émet un avertissement si des enregistrements sont introuvables (retourne des résultats partiels) |
| `restoreMany(ids)`    | Restaure plusieurs enregistrements                         | Tableau d'enregistrements restaurés               | N/A                                                                                          |
| `hardDeleteMany(ids)` | Supprime définitivement plusieurs enregistrements          | void                                              | N/A                                                                                          |

### Méthodes de requête {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Méthode                | Description                                                                 | Retourne                                      |
| ---------------------- | --------------------------------------------------------------------------- | --------------------------------------------- |
| `findAll()`            | Retourne uniquement les enregistrements actifs (filtrage automatique)       | Tableau d'enregistrements non supprimés       |
| `findById(id)`         | Retourne uniquement s'il n'est pas supprimé (filtrage automatique)          | Enregistrement ou null                        |
| `findAllWithDeleted()` | Retourne tous les enregistrements, y compris ceux supprimés logiquement     | Tableau de tous les enregistrements           |
| `findDeleted()`        | Retourne uniquement les enregistrements supprimés logiquement               | Tableau d'enregistrements supprimés           |

## Filtrage automatique des requêtes {#automatic-query-filtering}

Les requêtes SELECT excluent automatiquement les enregistrements supprimés logiquement dans les patterns Repository et DAL :

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Fonctionnement {#how-it-works}

Le plugin utilise l'interception de requêtes de `@kysera/executor` :

1. `createORM` ou `createExecutor` enveloppe Kysely avec un exécuteur prenant en charge les plugins
2. L'exécuteur intercepte les appels `.selectFrom()`, `.updateTable()` et `.deleteFrom()` à l'aide d'un Proxy
3. Lorsqu'une requête est construite, `interceptQuery()` est appelé pour chaque plugin
4. Le plugin de suppression logique ajoute `WHERE deleted_at IS NULL` au constructeur de requêtes — filtrant les résultats SELECT et restreignant la portée des lignes pour UPDATE/DELETE
5. La requête filtrée est exécutée

**Cela fonctionne automatiquement dans les patterns Repository et DAL.**

Les références avec alias sont gérées correctement : pour `selectFrom('users as u')`, le
plugin reçoit le nom de base `users` (de sorte que les listes d'inclusion/exclusion `tables`/`excludeTables`
continuent de correspondre) et qualifie le filtre avec l'alias
(`WHERE u.deleted_at IS NULL`). La forme en jointure croisée par tableau
(`selectFrom(['users as u', 'posts'])`) applique le filtre une fois par entrée de table
correspondante.

Les expressions de table communes (CTE) sont également prises en charge : l'exécuteur enregistre les
noms de chaînes passés à `with()` / `withRecursive()`, de sorte qu'un nom de CTE n'est jamais
confondu avec une table à suppression logique — `selectFrom('active_users')` sur une CTE ne reçoit
aucun filtre. Le *corps* de la CTE reste toutefois construit via l'exécuteur et est filtré
normalement.

### Comportement du filtrage {#filtering-behavior}

| Type de requête | Filtrée ? | Notes                                                                                     |
| --------------- | --------- | ----------------------------------------------------------------------------------------- |
| SELECT          | ✅ Oui    | `WHERE deleted_at IS NULL` automatique                                                    |
| INSERT          | ❌ Non    | Les insertions ne sont pas affectées                                                      |
| UPDATE          | ✅ Oui    | Restreint avec `deleted_at IS NULL` — les lignes supprimées logiquement sont intouchables |
| DELETE          | ✅ Oui    | Restreint avec `deleted_at IS NULL` ; non converti en suppression logique — utilisez `softDelete()` |

**Important** : Les instructions DELETE sont restreintes aux lignes actives mais NE SONT PAS automatiquement converties en suppressions logiques. C'est un choix de conception pour plus de simplicité et de clarté. Utilisez la méthode `softDelete()` pour effectuer des suppressions logiques.

## Exemples d'utilisation {#usage-examples}

### Exemples avec le pattern Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Exemples avec le pattern DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Pattern combiné (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Schéma de base de données {#database-schema}

Assurez-vous que vos tables disposent de la colonne deleted_at :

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

## Prise en charge des transactions {#transaction-support}

Liez les dépôts à la transaction avec `withTransaction(trx)` avant d'effectuer des modifications. Appeler `orm.createRepository` seul lie toujours le dépôt à l'exécuteur externe.

### Pattern Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Pattern DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Suppression logique en cascade {#cascade-soft-delete}

Pour les entités liées, implémentez manuellement la suppression logique en cascade :

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Les plugins sont automatiquement propagés aux transactions**, de sorte que le filtrage de suppression logique fonctionne correctement dans les deux patterns.

## Surcharge par requête {#per-query-override}

Vous pouvez exclure des requêtes du filtre de suppression logique sans désactiver aucun autre
plugin en dérivant un exécuteur porté par des métadonnées.

### Utilisation de withPluginMetadata (recommandé) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Le canal de métadonnées est cloisonné : seuls les plugins qui lisent explicitement une clé y
réagissent. Le plugin de suppression logique ignore son filtre lorsque
`metadata.includeDeleted === true` ; les plugins de sécurité tels que RLS ignorent délibérément
ce canal, afin que l'exclusion ne puisse pas élargir la visibilité entre locataires.

### Pourquoi ne pas utiliser getRawDb ? {#why-not-getrawdb}

`getRawDb()` retourne l'instance Kysely brute et contourne **tous** les intercepteurs de
plugins — pas uniquement la suppression logique. Avec un plugin RLS installé, cela transforme
une requête inoffensive d'« inclusion des lignes supprimées » en une fuite de données inter-locataires. Réservez
`getRawDb()` aux opérations internes véritablement sans plugin et utilisez `withPluginMetadata`
pour les exclusions ciblées.

## Bonnes pratiques {#best-practices}

### 1. Conception du schéma {#1-schema-design}

Utilisez toujours des colonnes `deleted_at` acceptant NULL :

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Index de base de données {#2-database-indexes}

Créez des index partiels pour les enregistrements actifs (PostgreSQL) :

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Pour MySQL et SQLite, utilisez des index classiques :

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Nettoyage périodique {#3-periodic-cleanup}

Supprimez définitivement les anciens enregistrements supprimés logiquement pour éviter le gonflement des tables :

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Opérations en cascade {#4-cascade-operations}

Implémentez la suppression logique en cascade pour les entités liées :

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Contraintes d'unicité {#5-unique-constraints}

Pour n'autoriser qu'une seule ligne active par adresse e-mail, supprimez toute contrainte d'unicité inconditionnelle sur `email` dans le cadre d'une migration vérifiée. `UNIQUE (email, deleted_at)` autorise plusieurs lignes actives car `deleted_at` accepte NULL. Avant de restaurer un enregistrement supprimé, gérez un éventuel conflit avec une ligne active plus récente.

PostgreSQL et SQLite prennent en charge un index unique partiel.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Pour MySQL, indexez une valeur générée qui n'est `NULL` que pour les lignes supprimées. Faites correspondre la longueur et la collation de la colonne email source. Cet exemple suppose que les lignes actives ont une adresse e-mail non nulle.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Validation de schéma (optionnelle) {#schema-validation-optional}

Le plugin de suppression logique prend en charge en option la validation de schéma Zod pour la configuration :

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Le package principal `@kysera/soft-delete` fonctionne sans Zod installé. N'importez depuis `/schema` que si vous avez besoin de la validation à l'exécution.
:::

## Architecture {#architecture}

Le plugin de suppression logique utilise la couche unifiée `@kysera/executor` :

### Interface du plugin {#plugin-interface}

Le plugin implémente l'interface standard `Plugin` de `@kysera/executor` :

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Fonctionnement {#how-it-works-1}

1. **Interception de requêtes** : Le hook `interceptQuery()` ajoute `WHERE deleted_at IS NULL` aux requêtes SELECT et restreint la portée des lignes pour les instructions UPDATE/DELETE
2. **Extensions de Repository** : Le hook `extendRepository()` ajoute des méthodes de suppression logique (softDelete, restore, etc.)
3. **Exclusion cloisonnée** : Les méthodes d'extension devant atteindre des lignes supprimées logiquement (`restore()`, `findDeleted()`, ...) utilisent en interne le canal `withPluginMetadata` au lieu de contourner tous les plugins
4. **Prise en charge multi-pattern** : Fonctionne avec les patterns Repository et DAL

La vérification d'existence de `restore()` lit en plus via le cache de lignes par opération de `@kysera/core` (v0.10+) : lorsque le plugin d'audit enveloppe le même appel, sa récupération des anciennes valeurs dispose d'une visibilité identique et la vérification réutilise ce SELECT au lieu d'en émettre un second. Le comportement reste inchangé lorsque le plugin s'exécute seul.

Sur PostgreSQL et SQLite, `softDelete()` regroupe sa relecture post-mise à jour dans une seule instruction `UPDATE ... RETURNING` (v0.10+) ; MySQL et MSSQL conservent le chemin en deux instructions UPDATE + SELECT. Les résultats et les erreurs sont identiques sur tous les dialectes.

### Pattern Method Override {#method-override-pattern}

**IMPORTANT** : La suppression logique elle-même utilise le pattern **Method Override** — un `DELETE` n'est jamais converti silencieusement :

| Opération               | Comportement                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| ✅ Requêtes SELECT      | Filtrées automatiquement (`WHERE deleted_at IS NULL`)                                       |
| ✅ Instructions UPDATE  | Restreintes avec `deleted_at IS NULL` — les lignes supprimées logiquement sont intouchables |
| ✅ Instructions DELETE  | Restreintes avec `deleted_at IS NULL` ; NON converties en suppressions logiques             |
| ✅ Méthodes Repository  | Étendues avec `softDelete()`, `restore()`, etc.                                             |
| ✅ Suppression définitive | Utilisez la méthode `hardDelete()` pour un véritable DELETE                               |

**Cette conception est intentionnelle pour plus de simplicité et de clarté.** Les utilisateurs doivent appeler explicitement `softDelete()` au lieu de `delete()` pour effectuer des suppressions logiques.

### Caractéristiques de performance {#performance-characteristics}

- **Surcoût SELECT** : Minimal (ajoute une clause WHERE)
- **Opérations par lots** : Requête unique pour plusieurs enregistrements
- **Prise en charge des index** : Index partiels recommandés (PostgreSQL)
- **Prise en charge des transactions** : Conformité ACID complète
## Voir aussi {#see-also}

- [Présentation des plugins](/fr/docs/plugins/overview)
- [Guide de création de plugins](/fr/docs/plugins/authoring-guide)
- [Référence API @kysera/soft-delete](/fr/docs/api/soft-delete)
- [Référence API @kysera/executor](/fr/docs/api/executor)
- [Référence API @kysera/dal](/fr/docs/api/dal)
