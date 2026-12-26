---
symbols:
  - ALL_OPERATORS
  - ARRAY_OPERATORS
  - ApplyPluginsFunction
  - ArrayOperators
  - COMPARISON_OPERATORS
  - ColumnValidationOptions
  - ComparisonOperators
  - FieldOperators
  - LOGICAL_OPERATORS
  - NULL_OPERATORS
  - NullOperators
  - PluginOrm
  - RANGE_OPERATORS
  - RangeOperator
  - RepositoriesFromFactory
  - RepositoryFactoryMap
  - STRING_OPERATORS
  - SortSpec
  - StatusTransitionOptions
  - StringOperators
  - TableOperationsOptions
  - UpsertOptions
  - ValidationError
  - ValidationIssue
  - ValidationResult
  - applyCondition
  - applyWhereClause
  - createBaseRepository
  - createTableOperations
  - extractColumns
  - getAllowedColumnsFromPkConfig
  - hasOperators
  - isLogicalOperator
  - isOperatorObject
  - isValidOperator
  - normalizeSchema
  - validateColumnNames
  - validateConditions
  - validateOperators
title: "@kysera/repository"
description: "Référence API du package pour le pattern Repository"
slug: "/fr/docs/api/repository"
locale: "fr"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Implémentation type-safe du pattern Repository avec une conception indépendante de la bibliothèque de validation. Prend en charge Zod, Valibot, TypeBox ou la validation native TypeScript.

## Installation {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Aperçu {#overview}

**Dépendances :** @kysera/executor, @kysera/dal, @kysera/core
**Dépendances paires :** kysely >=0.29.0, zod ^4.3.6 (optionnel)

:::tip{title="Couche d'exécution unifiée"}
`@kysera/repository` utilise `@kysera/executor` en interne pour la gestion des plugins. Les plugins fonctionnent via l'interception de requêtes (`interceptQuery`) et les extensions de repository (`extendRepository`). Les intercepteurs de requêtes s'appliquent à la fois aux patterns Repository et DAL. Les extensions de repository fonctionnent uniquement avec le pattern Repository.
:::

## Exports principaux {#core-exports}

```typescript
// Factory functions
export { createRepositoryFactory } from './repository'
export { createRepositoriesFactory } from './helpers'
export { createSimpleRepository } from './repository'
export type { Executor, RepositoryFactoryMap, RepositoriesFromFactory } from './helpers'

// Repository manager with plugins
export { createORM, withPlugins } from './plugin'
export type { PluginOrm, ApplyPluginsFunction } from './plugin'

// Validation
export { getValidationMode, shouldValidate, createValidator, safeParse } from './validation'

// Validation adapters
export {
  zodAdapter,
  valibotAdapter,
  typeboxAdapter,
  nativeAdapter,
  customAdapter,
  normalizeSchema,
  isValidationSchema
} from './validation-adapter'
export type {
  ValidationSchema,
  ValidationError,
  ValidationIssue,
  ValidationResult
} from './validation-adapter'

// Base repository
export { createBaseRepository } from './base-repository'
export type { BaseRepository, RepositoryConfig, TableOperations } from './base-repository'

// Table operations
export { createTableOperations } from './table-operations'
export type { TableOperationsOptions } from './table-operations'

// Query operators
export {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators,
  extractColumns,
  applyCondition,
  applyWhereClause,
  InvalidOperatorError,
  InvalidOperatorValueError,
  ALL_OPERATORS,
  COMPARISON_OPERATORS,
  ARRAY_OPERATORS,
  STRING_OPERATORS,
  NULL_OPERATORS,
  RANGE_OPERATORS,
  LOGICAL_OPERATORS
} from './operators'
export type {
  FindOptions,
  FindResult,
  WhereClause,
  SortSpec,
  OperatorKey,
  ComparisonOperators,
  ArrayOperators,
  StringOperators,
  NullOperators,
  RangeOperator,
  FieldOperators,
  ConditionValue
} from './operators'

// Context-aware repository
export { ContextAwareRepository } from './context-aware'

// Upsert helpers
export { upsert, upsertMany, atomicStatusTransition } from './upsert'
export type { UpsertOptions, StatusTransitionOptions } from './upsert'

// Primary key & column-safety utilities
export { extractPrimaryKey } from './primary-key-utils'
export {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from './column-validation'
export type { ColumnValidationOptions } from './column-validation'

// Re-export executor types
export type { Plugin, QueryBuilderContext } from '@kysera/executor'
export { PluginValidationError, validatePlugins, resolvePluginOrder } from '@kysera/executor'

// Types AND runtime primary-key helpers (normalizePrimaryKeyConfig,
// isCompositeKey, getPrimaryKeyColumns, normalizePrimaryKeyInput, isValidRow)
export * from './types'
```

:::note{title="Erreurs d'opérateurs"}
`InvalidOperatorError` est levée pour les noms d'opérateurs inconnus (par ex. `$regex`),
tandis que `InvalidOperatorValueError` est levée lorsqu'un opérateur valide reçoit une
valeur mal formée (`$in` sans tableau, `$between` sans tuple à deux
éléments, un opérateur de chaîne avec une valeur qui n'est pas une chaîne, `$isNull` sans booléen).
Les deux échouent explicitement au lieu d'ignorer silencieusement le filtre, ce qui renverrait
toute la table. Voir [Opérateurs de requête](/fr/docs/api/repository/operators#error-handling).
:::

| Export | Rôle |
| --- | --- |
| `normalizeSchema` | Normaliser n'importe quel objet de type schéma en ValidationSchema. |
| `ValidationIssue` | Détails d'une erreur de validation |
| `isOperatorObject` | Vérifier si une valeur est un objet d'opérateur (possède des clés préfixées par $) |
| `isValidOperator` | Vérifier si une clé est un opérateur valide |
| `isLogicalOperator` | Vérifier si une clé est un opérateur logique (`$or`, `$and`) |
| `hasOperators` | Vérifier si la clause where utilise des opérateurs (par opposition à une simple égalité) |
| `validateOperators` | Valider tous les opérateurs dans une clause where |
| `extractColumns` | Extraire les noms de colonnes d'une clause where (pour la validation) |
| `applyCondition` | Analyser une valeur de condition et l'appliquer à un constructeur de requêtes |
| `applyWhereClause` | Appliquer une clause where (avec prise en charge de `$or`/`$and`) à un constructeur d'expressions |
| `ALL_OPERATORS` | Tous les opérateurs valides (pour la validation) |
| `COMPARISON_OPERATORS` | Tous les opérateurs de comparaison pris en charge |
| `ARRAY_OPERATORS` | Tous les opérateurs de tableau pris en charge |
| `STRING_OPERATORS` | Tous les opérateurs de chaîne de caractères pris en charge |
| `NULL_OPERATORS` | Tous les opérateurs de test de nullité pris en charge |
| `RANGE_OPERATORS` | Opérateur d'intervalle |
| `LOGICAL_OPERATORS` | Opérateurs logiques |
| `SortSpec` | Spécification de tri unique |
| `ComparisonOperators` | Opérateurs de comparaison pour les valeurs numériques et comparables |
| `ArrayOperators` | Opérateurs de tableau pour les requêtes IN/NOT IN |
| `StringOperators` | Opérateurs de motifs de chaînes de caractères |
| `NullOperators` | Opérateurs de vérification de nullité |
| `RangeOperator` | Opérateur d'intervalle pour les requêtes BETWEEN |
| `FieldOperators` | Tous les opérateurs combinés pour la valeur d'un champ |

## createRepositoryFactory {#createrepositoryfactory}

Crée une fabrique de repositories typée qui fournit des méthodes pour créer des repositories individuels.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}

// Executor accepts a Kysely instance, a Transaction, or a plugin-aware
// KyseraExecutor from @kysera/executor (alias of AnyExecutor from @kysera/core)
type Executor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### RepositoryConfig {#repositoryconfig}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string // factory.create() narrows this to keyof DB & string
  /**
   * PostgreSQL schema for this repository.
   * When set, all queries are scoped to this schema.
   * @example 'auth', 'admin', 'tenant_123'
   */
  schema?: string
  primaryKey?: PrimaryKeyColumn // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint // Default: 'number'
  /**
   * Database dialect configuration.
   * Recommended for production to avoid relying on Kysely internals.
   * @deprecated Wrapper kept for backwards compatibility — see note below
   */
  dialect?: DialectConfig
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity> // Optional result validation
    create: ValidationSchema // Required input validation
    update?: ValidationSchema // Optional update validation (uses create.partial() if omitted)
  }
  validateDbResults?: boolean // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
  logger?: KyseraLogger // Warnings and diagnostics. Default: silentLogger
}

// Primary key types
type PrimaryKeyColumn = string | string[] // Single: 'id', Composite: ['tenant_id', 'user_id']
type PrimaryKeyTypeHint = 'number' | 'string' | 'uuid'

// Dialect configuration
interface DialectConfig {
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // = Dialect from @kysera/core
}
```

:::note{title="DialectConfig est déprécié"}
`DialectConfig` est un wrapper hérité autour de l'union `Dialect`, conservé pour des raisons de
rétrocompatibilité. Pour tout nouveau code, importez `Dialect` depuis `@kysera/core`
lorsque vous avez besoin du type de dialecte lui-même.
:::

**Option de schéma :**

L'option `schema` active la prise en charge des schémas PostgreSQL pour les applications multi-locataires ou la séparation de domaines :

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

// Resolve tenantId from the authenticated request.
function createUserRepositories(db: Kysely<Database>, tenantId: string) {
  const factory = createRepositoryFactory(db)
  const inSchema = (schema: string) => factory.create({
    tableName: 'users',
    schema,
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return { tenant: inSchema(getTenantSchemaName(tenantId)), auth: inSchema('auth') }
}
```

### Exemple avec Zod {#example-with-zod}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})
```

### Exemple avec l'adaptateur natif (sans validation) {#example-with-native-adapter-no-validation}

```typescript
import { createRepositoryFactory, nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  email: string
  name: string
}

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: nativeAdapter<CreateUserInput>(),
    update: nativeAdapter<Partial<CreateUserInput>>()
  },
  validateDbResults: false
})
```

## Méthodes du Repository {#repository-methods}

Toutes les méthodes du repository sont type-safe et s'intègrent avec votre bibliothèque de validation configurée (Zod, Valibot, TypeBox ou TypeScript natif).

### Opérations sur un seul enregistrement {#single-record-operations}

<!-- doc-snippet: skip -->
```typescript
// Find by ID
async findById(id: PK): Promise<Entity | null>

// Create - validates input with create schema
async create(input: unknown): Promise<Entity>

// Update - validates input with update schema (or create.partial())
async update(id: PK, input: unknown): Promise<Entity>

// Delete - always a hard DELETE. The soft-delete plugin never converts this
// method; it adds separate softDelete()/restore()/hardDelete() methods instead.
async delete(id: PK): Promise<boolean>
```

**Intégration de la validation :**

Les méthodes `create` et `update` valident automatiquement les entrées à l'aide de vos schémas configurés :

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  age: z.number().min(18)
})

const factory = createRepositoryFactory(db)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})

// ✅ Valid input - passes validation
const user = await userRepo.create({
  email: 'alice@example.com',
  name: 'Alice',
  age: 25
})

// ❌ Invalid input - throws validation error
await userRepo.create({
  email: 'not-an-email',
  name: '',
  age: 15
})
// ValidationError: email must be valid email, name must not be empty, age must be >= 18

// Update validation (all fields optional by default)
await userRepo.update(user.id, {
  name: 'Alice Updated' // Only updating name - valid!
})
```

### Opérations par lots {#batch-operations}

<!-- doc-snippet: skip -->
```typescript
// Find multiple
async findByIds(ids: PK[]): Promise<Entity[]>

// Bulk create
async bulkCreate(inputs: unknown[]): Promise<Entity[]>

// Bulk update
async bulkUpdate(updates: Array<{ id: PK; data: unknown }>): Promise<Entity[]>

// Bulk delete
async bulkDelete(ids: PK[]): Promise<number>
```

**Comportement de `bulkCreate` :**

- **PostgreSQL/SQLite :** Utilise une seule requête `INSERT ... RETURNING` pour plus d'efficacité.
- **MySQL :** Insère les enregistrements un par un dans une transaction automatique (MySQL ne prend pas en charge `RETURNING`). Si une insertion échoue, tout le lot est annulé.

**Comportement de `bulkUpdate` :**

- Les mises à jour sont traitées **séquentiellement** (une à la fois, pas en parallèle).
- Si un enregistrement est introuvable, une `NotFoundError` est levée immédiatement et les mises à jour restantes sont ignorées.
- Pour garantir l'atomicité, encapsulez l'appel dans une transaction : `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — le callback doit utiliser un repository lié à la transaction (les appels sur le repository externe s'échappent de la transaction et, depuis kysely 0.29, provoquent un interblocage sur SQLite à connexion unique)

### Opérations de requête {#query-operations}

<!-- doc-snippet: skip -->
```typescript
// Find all
async findAll(): Promise<Entity[]>

// Find with conditions (simple equality)
async find(options?: { where?: Record<string, unknown> }): Promise<Entity[]>

// Find with advanced operators, sorting, and column selection
async find<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols>[]>

// Find one
async findOne<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols> | null>

// Count
async count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

// Exists
async exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

// Find with count (for pagination UI)
async findAndCount<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<{
  items: Pick<Entity, Cols>[]
  total: number
}>
```

### find() enrichi avec des opérateurs {#enhanced-find-with-operators}

La méthode `find()` prend en charge les opérateurs de requête de style MongoDB pour le filtrage avancé, le tri et la sélection de colonnes :

```typescript standalone
import type { FindOptions, WhereClause } from '@kysera/repository'

interface User { id: number; email: string; status: string }
const where: WhereClause<User> = { status: { $eq: 'active' } }

// Use sort for multiple columns. For a single column, use orderBy and orderDirection.
const page: FindOptions<User, 'id' | 'email'> = {
  where,
  select: ['id', 'email'],
  sort: [{ column: 'email', direction: 'asc' }, { column: 'id', direction: 'asc' }],
  limit: 20,
  offset: 0
}
```

**Opérateurs pris en charge :**

| Opérateur | Description | Exemple |
|----------|-------------|---------|
| `$eq` | Égal à | `{ status: { $eq: 'active' } }` |
| `$ne` | Différent de | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Supérieur à | `{ age: { $gt: 18 } }` |
| `$gte` | Supérieur ou égal à | `{ age: { $gte: 18 } }` |
| `$lt` | Inférieur à | `{ price: { $lt: 100 } }` |
| `$lte` | Inférieur ou égal à | `{ price: { $lte: 100 } }` |
| `$in` | Valeur dans le tableau | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Valeur absente du tableau | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Motif SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE insensible à la casse (tous dialectes) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Contient la sous-chaîne | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Commence par | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Se termine par | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Valeur dans l'intervalle | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Est NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | N'est pas NULL | `{ email: { $isNotNull: true } }` |
| `$or` | OU logique | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | ET logique | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Sémantique NULL de MongoDB"}
`$ne` et `$nin` suivent la sémantique MongoDB : les lignes où la colonne vaut `NULL`
**correspondent**. Kysera les compile en `(col <> ? OR col IS NULL)` et
`(col NOT IN (...) OR col IS NULL)` — en SQL standard, `<>` / `NOT IN` ignoreraient
silencieusement les lignes NULL. Pour exclure également les valeurs NULL, ajoutez `null` à la liste
(`$nin: [x, null]`) ou combinez avec `$isNotNull: true`. Symétriquement,
`$in: [x, null]` correspond aux lignes NULL, et `$ne: null` est compilé en `IS NOT NULL`.
:::

**Exemples :**

```typescript
// Simple equality (backwards compatible)
const activeUsers = await userRepo.find({ where: { status: 'active' } })

// With comparison operators
const adults = await userRepo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] }
  }
})

// With string operators
const exampleEmails = await userRepo.find({
  where: {
    email: { $like: '%@example.com' }
  }
})

// With logical operators
const relevantUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { $and: [{ role: 'user' }, { verified: true }] }
    ]
  }
})

// With sorting
const recentUsers = await userRepo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// With multiple sort columns
const sortedUsers = await userRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// With column selection
const userEmails = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns Pick<User, 'id' | 'email' | 'name'>[]

// findAndCount for pagination UI
const { items, total } = await userRepo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})
console.log(`Showing ${items.length} of ${total} results`)
```

**Gestion des valeurs nulles :**

```typescript
// Find users with no deleted_at (not soft-deleted)
const activeUsers = await userRepo.find({
  where: { deletedAt: { $isNull: true } }
})

// Find users with verified email
const verifiedUsers = await userRepo.find({
  where: { emailVerifiedAt: { $isNotNull: true } }
})

// Direct null comparison
const nullNameUsers = await userRepo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

**Combinaison d'opérateurs :**

```typescript
// Multiple operators on same field
const priceRange = await productRepo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $in: ['electronics', 'books'] },
    description: { $contains: 'sale' }
  }
})

// Nested logical conditions
const complexQuery = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { createdAt: { $gte: oneMonthAgo } }
        ]
      }
    ]
  }
})
```

### Pagination {#pagination}

<!-- doc-snippet: skip -->
```typescript
// Offset pagination
async paginate(options: {
  limit: number
  offset?: number
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  total: number
  limit: number
  offset: number
}>

// Cursor pagination
async paginateCursor<K extends keyof Entity>(options: {
  limit: number
  cursor?: { value: Entity[K]; id: PK } | null
  orderBy?: K
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  nextCursor: { value: Entity[K]; id: PK } | null
  hasMore: boolean
}>
```

### Prise en charge des transactions {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Crée plusieurs repositories à la fois pour la prise en charge des transactions. Cet assistant fournit un pattern clair pour gérer plusieurs repositories avec un exécuteur partagé.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Exemple {#example}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.posts.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Alice', email: 'alice@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

## createORM {#createorm}

Crée un conteneur de plugins (gestionnaire de repositories) avec prise en charge des plugins. Malgré son nom, `createORM` n'est pas un ORM traditionnel : c'est un conteneur de plugins léger qui gère les repositories et assure une exécution unifiée des plugins via `@kysera/executor`.

<!-- doc-snippet: skip -->
```typescript
async function createORM<DB>(
  db: Kysely<DB>, // a KyseraExecutor is accepted too — it is a Kysely subtype
  plugins?: Plugin[]
): Promise<PluginOrm<DB>>

interface PluginOrm<DB> {
  /** Plugin-aware executor from @kysera/executor (declared as Kysely<DB>) */
  executor: Kysely<DB>
  /** Create a repository with plugin support */
  createRepository: <T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ) => T
  /** Apply plugin interceptors to query builders */
  applyPlugins: ApplyPluginsFunction
  /** Registered plugins in resolved order */
  plugins: readonly Plugin[]
  /** Create a DAL context with plugins */
  createContext(): DbContext<DB>
  /** Execute a transaction with both Repository and DAL patterns */
  transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T>
}

type ApplyPluginsFunction = <QB extends AnyQueryBuilder>(
  qb: QB,
  operation: string,
  table: string,
  metadata?: Record<string, unknown>
) => QB
```

:::note{title="Type déclaré vs type à l'exécution"}
`PluginOrm.executor` (ainsi que l'exécuteur passé aux fabriques de repositories) est
déclaré comme un simple `Kysely<DB>` afin que le code typé Kysely existant l'accepte sans
cast. À l'exécution, il s'agit de l'exécuteur compatible avec les plugins créé par
`createExecutor()` — utilisez `isKyseraExecutor()` / `getPlugins()` depuis
`@kysera/executor` pour l'introspecter.
:::

**Paramètres :**

- `db` - Instance de base de données Kysely ou KyseraExecutor (si un exécuteur est passé, ses plugins sont utilisés)
- `plugins` - Tableau optionnel de plugins à appliquer (fusionnés avec les plugins de l'exécuteur si un exécuteur est passé)

**Retourne :** `Promise<PluginOrm<DB>>` - Conteneur de plugins avec exécuteur et fabrique de repositories

**Qu'est-ce que createORM ?**

`createORM` est un **conteneur de plugins** et un **gestionnaire de repositories**, et non un ORM traditionnel. Il fournit :

- L'initialisation et la gestion du cycle de vie des plugins
- L'interception unifiée des requêtes entre les repositories
- Une fabrique de repositories avec des extensions de plugins
- La prise en charge des transactions pour les patterns Repository et DAL

**Comment cela fonctionne :**

1. Crée un exécuteur compatible avec les plugins à l'aide de `createExecutor(db, plugins)` depuis `@kysera/executor`
2. Les plugins sont validés, leurs dépendances sont résolues et ils sont initialisés
3. Les intercepteurs de requêtes (`interceptQuery`) s'appliquent automatiquement via la fonction `applyPlugins`
4. Les extensions de repository (`extendRepository`) ajoutent des méthodes personnalisées lors de `createRepository`
5. Fournit `createContext()` pour l'intégration DAL et `transaction()` pour les patterns CQRS-lite

### Exemple de base {#basic-example}

```typescript standalone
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
  const orm = await createORM<Database>(db, [rlsPlugin({ schema }), softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      const active = await users.findAll()
      await users.softDelete(targetId)
      await users.restore(targetId)
      return active
    })
}
```

### Pattern CQRS-lite : Repository + DAL {#cqrs-lite-pattern-repository--dal}

Combinez Repository (pour les écritures avec validation) et DAL (pour les lectures complexes) dans la même transaction :

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  user_stats: { user_id: number; visit_count: number }
  aggregates: { user_id: number; total: number }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats')
    .innerJoin('aggregates', 'aggregates.user_id', 'user_stats.user_id')
    .select(['user_stats.visit_count', 'aggregates.total'])
    .where('user_stats.user_id', '=', id)
    .executeTakeFirst()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

### Avancé : Pattern d'exécuteur partagé {#advanced-shared-executor-pattern}

Pour un contrôle et une réutilisabilité optimaux, créez d'abord un exécuteur et partagez-le entre les patterns Repository et DAL :

```typescript standalone
import { createContext, createQuery, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}



async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const dal = createContext<Database>(executor)
  const getUsers = createQuery((ctx: DbContext<Database>) =>
    ctx.db.selectFrom('users').selectAll().execute()
  )
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await getUsers(dal)
    }))
}
```

**Avantages de l'exécuteur partagé :**

- Source de vérité unique pour la configuration des plugins
- Les intercepteurs de requêtes fonctionnent de manière cohérente dans Repository et DAL
- Meilleures performances (plugins initialisés une seule fois)
- Tests plus simples (simuler l'exécuteur une seule fois)

## Adaptateurs de validation {#validation-adapters}

Kysera Repository prend en charge plusieurs bibliothèques de validation grâce à des adaptateurs. Cela élimine le verrouillage fournisseur (vendor lock-in) et vous laisse choisir votre bibliothèque de validation préférée.

### Interface ValidationSchema {#validationschema-interface}

Tous les adaptateurs implémentent cette interface unifiée :

```typescript
interface ValidationSchema<T = unknown> {
  parse(data: unknown): T // Parse and validate (throws on error)
  safeParse(data: unknown): ValidationResult<T> // Safe parse (returns result)
  partial?(): ValidationSchema<Partial<T>> // Make all fields optional (for update)
}

type ValidationResult<T> = { success: true; data: T } | { success: false; error: ValidationError }
```

### zodAdapter {#zodadapter}

```typescript standalone
import { z } from 'zod'
import { zodAdapter } from '@kysera/repository'

const UserSchema = z.object({
  name: z.string(),
  email: z.string().email(),
  age: z.number().min(18)
})

const schemas = {
  create: zodAdapter(UserSchema),
  update: zodAdapter(UserSchema.partial())
}
```

### valibotAdapter {#valibotadapter}

<!-- doc-snippet: skip -->
```typescript
import * as v from 'valibot'
import { valibotAdapter } from '@kysera/repository'

const UserSchema = v.object({
  name: v.string(),
  email: v.string([v.email()]),
  age: v.number([v.minValue(18)])
})

const validator = valibotAdapter(UserSchema, v)

schemas: {
  create: valibotAdapter(UserSchema, v),
}
```

### typeboxAdapter {#typeboxadapter}

<!-- doc-snippet: skip -->
```typescript
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { typeboxAdapter } from '@kysera/repository'

const UserSchema = Type.Object({
  name: Type.String(),
  email: Type.String({ format: 'email' }),
  age: Type.Number({ minimum: 18 })
})

const validator = typeboxAdapter(UserSchema, Value)

schemas: {
  create: typeboxAdapter(UserSchema, Value),
}
```

### nativeAdapter {#nativeadapter}

Aucune validation à l'exécution — simple assertion de type. À utiliser lorsque vous faites confiance à vos sources de données.

```typescript standalone
import { nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  name: string
  email: string
  age: number
}

const schemas = {
  create: nativeAdapter<CreateUserInput>(),
  update: nativeAdapter<Partial<CreateUserInput>>(),
}
```

### customAdapter {#customadapter}

Créez votre propre adaptateur de validation à partir d'une simple fonction de validation :

```typescript standalone
import { customAdapter } from '@kysera/repository'

interface CreateUserInput { email: string }

const schemas = {
  create: customAdapter<CreateUserInput>(data => {
    if (typeof data !== 'object' || !data || !('email' in data) ||
        typeof data.email !== 'string' || !data.email.includes('@')) {
      throw new Error('Invalid email')
    }
    return { email: data.email }
  })
}
```

## withPlugins {#withplugins}

Fonction utilitaire simplifiée permettant de créer un seul repository avec des plugins. Il s'agit d'un wrapper pratique autour de `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Exemple de base {#basic-example-1}

```typescript standalone
import { withPlugins } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const createUsers = (db: Kysely<Database>) =>
  createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => ({ id: row.id, email: row.email, name: row.name }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })

async function createUserTools(db: Kysely<Database>) {
  const users = await withPlugins(createUsers, db, [softDeletePlugin()])
  type User = Pick<Database['users'], 'id' | 'name' | 'email'>
  const extended = users as typeof users & SoftDeleteMethods<User>
  return {
    archive: (id: number) => extended.softDelete(id),
    restore: (id: number) => extended.restore(id)
  }
}
```

**Quand l'utiliser :**

- Configuration simple d'un repository unique avec des plugins
- Vous n'avez pas besoin d'intégration DAL
- Vous souhaitez un minimum de code répétitif (boilerplate)

**Utilisez plutôt `createORM()` lorsque :**

- Vous créez plusieurs repositories avec des plugins partagés
- Vous avez besoin de l'intégration DAL (`createContext`, `transaction`)
- Vous souhaitez prendre en charge le pattern CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Classe de base abstraite pour les repositories nécessitant une gestion propre des transactions via le changement d'exécuteur.

<!-- doc-snippet: skip -->
```typescript
abstract class ContextAwareRepository<DB, Table extends string> {
  constructor(executor: Executor<DB>, tableName: Table)

  /** Create a new repository instance with a different executor (e.g., transaction) */
  withExecutor(executor: Executor<DB>): this

  /** Protected accessor for the current executor */
  protected get db(): Executor<DB>

  /** The table name this repository operates on */
  readonly tableName: Table
}
```

### Exemple d'utilisation {#example-usage}

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await trx.insertInto('posts').values({ title: 'First post', user_id: author.id }).returningAll().executeTakeFirstOrThrow()
    return { author, post }
  })
}
```

**Avantages :**

- API épurée : pas de paramètre `executor` dans chaque méthode
- Typage sûr : `withExecutor()` retourne le même type de repository avec toutes ses méthodes
- Préservation de l'instance : les propriétés et méthodes personnalisées sont conservées

## Utilitaires d'upsert {#upsert-helpers}

`upsert` et `upsertMany` exécutent `INSERT ... ON CONFLICT (...) DO UPDATE` sur PostgreSQL et SQLite. Utilisez une clé primaire ou une contrainte d'unicité comme cible de conflit. L'option `returning: true` nécessite une version de base de données prenant en charge `RETURNING`.

La clause `ON DUPLICATE KEY UPDATE` de MySQL peut correspondre à n'importe quel index unique. Elle ne permet pas d'exprimer la cible de conflit explicite requise par ces utilitaires. N'utilisez aucun de ces deux utilitaires avec MySQL ou SQL Server. Si votre application MySQL accepte délibérément n'importe quelle clé unique correspondante, utilisez directement `onDuplicateKeyUpdate()` de Kysely.

### upsert {#upsert}

Passez une instance ou une transaction Kysely, le nom de la table, une ligne et un ensemble d'options. Les colonnes d'entrée utilisent le type `Insertable` de Kysely. Le résultat utilise `Selectable`, de sorte que les colonnes générées ont leurs types de lecture en base de données.

```typescript
import type { Insertable, Selectable } from 'kysely'
import type { Executor, UpsertOptions } from '@kysera/repository'

declare function upsert<DB, Table extends keyof DB & string>(
  db: Executor<DB>,
  table: Table,
  data: Insertable<DB[Table]>,
  options: UpsertOptions<Insertable<DB[Table]>>
): Promise<Selectable<DB[Table]> | undefined>
```

| Option | Comportement |
| --- | --- |
| `conflictColumns` | Tableau requis de noms de colonnes, formant une clé composite si nécessaire. |
| `updateColumns` | Fournissez une liste non vide pour limiter les mises à jour. Par défaut, toutes les colonnes fournies sauf les colonnes de conflit sont mises à jour. |
| `returning` | Vaut `false` par défaut, ce qui se résout en `undefined`. Passez `true` pour demander la ligne insérée ou mise à jour. |

### upsertMany {#upsertmany}

Passez un tableau de lignes ayant la même structure. Par défaut, la première ligne détermine quelles colonnes sont mises à jour, à l'exclusion de la cible de conflit. Chaque mise à jour lit ses valeurs depuis la ligne `excluded` correspondante. Utilisez `updateColumns` pour spécifier explicitement une liste commune.

| Options | Type de retour | Entrée vide |
| --- | --- | --- |
| `returning` omis ou `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Exemples d'upsert {#upsert-examples}

Cet exemple suppose une contrainte d'unicité sur `users.email`.

```typescript
import { upsert, upsertMany } from '@kysera/repository'

const alice = await upsert(
  db,
  'users',
  { email: 'alice@example.com', name: 'Alice' },
  { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
)
console.log(alice?.id)

const rows = await db.transaction().execute(trx =>
  upsertMany(
    trx,
    'users',
    [
      { email: 'alice@example.com', name: 'Alice Smith' },
      { email: 'bob@example.com', name: 'Bob Jones' }
    ],
    { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
  )
)
console.log(rows.map(row => row.id))
```

### atomicStatusTransition {#atomicstatustransition}

Utilisez une clé unique dans `where` et fournissez les statuts actuel et cible requis. L'`UPDATE` conditionnel ne s'applique qu'aux lignes dans l'état attendu. Une clause `where` trop large peut modifier plusieurs lignes même si l'utilitaire n'en retourne qu'une seule.

Par défaut, l'utilitaire utilise `UPDATE ... RETURNING`. Un résultat `null` signifie qu'aucune ligne n'a été retournée : la clé peut être manquante ou son statut a peut-être déjà changé. Dans Kysera 0.10.7, `returning: false` vérifie d'abord le nombre de lignes affectées. Si la mise à jour n'a modifié aucune ligne, l'utilitaire retourne `null` sans effectuer de lecture. Sinon, il lit la ligne avec la même clé et le statut cible. Le statut cible a la priorité sur un champ en conflit dans `additionalUpdates`. Une autre modification peut survenir entre ces requêtes ; utilisez une transaction lorsque l'état retourné et les opérations suivantes doivent être cohérents.

```typescript
import type { Selectable } from 'kysely'
import type { Executor } from '@kysera/repository'

declare function atomicStatusTransition<DB, Table extends keyof DB & string, S>(
  db: Executor<DB>,
  table: Table,
  where: Partial<Selectable<DB[Table]>>,
  options: StatusTransitionOptions<Selectable<DB[Table]>, S>
): Promise<Selectable<DB[Table]> | null>

interface StatusTransitionOptions<T, S> {
  /** Column name containing the status (default: 'status') */
  statusColumn?: string
  /** Current status that must match for the transition to occur */
  fromStatus: S
  /** New status to set */
  toStatus: S
  /** Additional data to update along with the status */
  additionalUpdates?: Partial<T>
  /** Use UPDATE RETURNING. Set false for a separate read after a successful write. */
  returning?: boolean
}
```

La table ci-dessous utilise une clé primaire sur `id`. Réessayer la même prise en charge sur une ligne déjà à l'état `processing` ne pourra pas remporter la mise à jour conditionnelle.

```typescript standalone
import type { Kysely } from 'kysely'
import { atomicStatusTransition } from '@kysera/repository'

interface PaymentDatabase {
  payments: {
    id: number
    status: 'pending' | 'processing' | 'completed'
    started_at: Date | null
  }
}

async function claimPayment(db: Kysely<PaymentDatabase>, paymentId: number) {
  return atomicStatusTransition(db, 'payments', { id: paymentId }, {
    fromStatus: 'pending',
    toStatus: 'processing',
    additionalUpdates: { started_at: new Date() }
  })
}
```

Cela protège une transition d'état en base de données. Pour une opération externe telle que l'envoi d'un paiement, utilisez également une clé d'idempotence ou une outbox transactionnelle.

## TableOperations {#tableoperations}

Interface bas niveau pour les opérations de base de données. Utilisée en interne par `createBaseRepository`, elle peut également être employée directement pour des implémentations de repositories personnalisées.

<!-- doc-snippet: skip -->
```typescript
function createTableOperations<DB, TableName extends keyof DB & string>(
  db: Executor<DB>,
  tableName: TableName,
  pkConfig?: PrimaryKeyConfig,
  options?: TableOperationsOptions | DialectConfig
): TableOperations<DB[TableName]>

interface TableOperationsOptions {
  /** Database dialect type (optional, defaults to auto-detection) */
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
  /** PostgreSQL schema for queries. When set, all queries are scoped to this schema. */
  schema?: string
}

interface TableOperations<Table> {
  selectAll(): Promise<Selectable<Table>[]>
  selectById(id: PrimaryKeyInput): Promise<Selectable<Table> | undefined>
  selectByIds(ids: PrimaryKeyInput[]): Promise<Selectable<Table>[]>
  selectWhere(conditions: Record<string, unknown>): Promise<Selectable<Table>[]>
  selectOneWhere(conditions: Record<string, unknown>): Promise<Selectable<Table> | undefined>
  insert(data: unknown): Promise<Selectable<Table>>
  insertMany(data: unknown[]): Promise<Selectable<Table>[]>
  updateById(id: PrimaryKeyInput, data: unknown): Promise<Selectable<Table> | undefined>
  deleteById(id: PrimaryKeyInput): Promise<boolean>
  deleteByIds(ids: PrimaryKeyInput[]): Promise<number>
  count(conditions?: Record<string, unknown>): Promise<number>
  paginate(options: {
    limit: number
    offset: number
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
  paginateCursor(options: {
    limit: number
    cursor?: { value: unknown; id: PrimaryKeyInput } | null
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
}
```

**Prise en charge des schémas :**

Lorsque `options.schema` est fourni, toutes les requêtes sont automatiquement restreintes à ce schéma PostgreSQL à l'aide de `.withSchema()` de Kysely :

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Exemple : Repository personnalisé {#example-custom-repository}

```typescript
import { createTableOperations } from '@kysera/repository'

const operations = createTableOperations(db, 'users', {
  columns: 'id',
  type: 'number'
})

// Use operations directly
const users = await operations.selectAll()
const user = await operations.selectById(1)
await operations.insert({ name: 'Alice', email: 'alice@example.com' })
```

### Exemple : Multi-tenant avec schéma {#example-multi-tenant-with-schema}

```typescript
import { createTableOperations } from '@kysera/repository'

function createTenantOperations(tenantId: string) {
  return createTableOperations(db, 'users', { columns: 'id', type: 'number' }, {
    schema: `tenant_${tenantId}`,
    dialect: 'postgres'
  })
}

// Each tenant's operations are scoped to their schema
const tenant1Ops = createTenantOperations('acme')
const tenant2Ops = createTenantOperations('globex')

const acmeUsers = await tenant1Ops.selectAll() // FROM "tenant_acme"."users"
const globexUsers = await tenant2Ops.selectAll() // FROM "tenant_globex"."users"
```

## Interface BaseRepository {#baserepository-interface}

L'interface de base que tous les repositories implémentent :

```typescript
interface BaseRepository<DB, Entity, PK = number> {
  // Single operations
  findById(id: PK): Promise<Entity | null>
  findAll(): Promise<Entity[]>
  create(input: unknown): Promise<Entity>
  update(id: PK, input: unknown): Promise<Entity>
  delete(id: PK): Promise<boolean>

  // Batch operations
  findByIds(ids: PK[]): Promise<Entity[]>
  bulkCreate(inputs: unknown[]): Promise<Entity[]>
  bulkUpdate(updates: { id: PK; data: unknown }[]): Promise<Entity[]>
  bulkDelete(ids: PK[]): Promise<number>

  // Query operations with operator support
  find<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]>

  findOne<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<(Cols extends keyof Entity ? Pick<Entity, Cols> : Entity) | null>

  count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

  exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

  findAndCount<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<{
    items: Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]
    total: number
  }>

  // Pagination (option/result shapes are inline — see the Pagination section)
  paginate(options: {
    limit: number
    offset?: number
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
  }): Promise<{ items: Entity[]; total: number; limit: number; offset: number }>
  paginateCursor<K extends keyof Entity>(options: {
    limit: number
    cursor?: { value: Entity[K]; id: PK } | null
    orderBy?: K
    orderDirection?: 'asc' | 'desc'
  }): Promise<{
    items: Entity[]
    nextCursor: { value: Entity[K]; id: PK } | null
    hasMore: boolean
  }>

  // Transaction
  transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>
}
```

## Intégration des plugins {#plugin-integration}

### Types de plugins {#plugin-types}

Les plugins peuvent fournir deux types de fonctionnalités :

1. **Intercepteurs de requêtes** (`interceptQuery`) - Modifient les requêtes avant leur exécution
   - Exemples : filtrage de suppression logique (soft-delete), politiques RLS
   - Fonctionnent avec les patterns Repository et DAL
   - Appliqués automatiquement par l'exécuteur compatible avec les plugins

2. **Extensions de repository** (`extendRepository`) - Ajoutent des méthodes aux repositories
   - Exemples : `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Fonctionnent uniquement avec le pattern Repository
   - Appliquées par `createORM` lors de la création du repository

### Flux d'exécution des plugins {#plugin-execution-flow}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  // The plugin adds a method and filters ordinary queries.
  await users.softDelete(userId)
  return users.findAll() // SELECT ... FROM users WHERE deleted_at IS NULL
}
```

### Travailler avec l'exécuteur {#working-with-executor}

Vous pouvez accéder à l'exécuteur sous-jacent depuis le gestionnaire de repositories :

```typescript standalone
import { createORM } from '@kysera/repository'
import { isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function inspectExecutor(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const executor = orm.executor
  if (!isKyseraExecutor<Database>(executor)) throw new Error('Expected a Kysera executor')
  return {
    plugins: getPlugins<Database>(executor).map(p => p.name),
    wrapsOriginal: getRawDb<Database>(executor) === db
  }
}
```

### Propagation des plugins dans les transactions {#transaction-plugin-propagation}

Les plugins se propagent automatiquement à travers les transactions :

```typescript
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }),
  softDeletePlugin()
])

await orm.transaction(async (ctx) => {
  // Keep the transaction and its active interceptors.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)

  // All queries inherit plugins from executor
  const users = await userRepo.findAll()  // RLS + soft-delete applied
  await userRepo.create({ email: 'new@example.com', name: 'New User' })
})
```

## Types de clés primaires {#primary-key-types}

Kysera Repository prend en charge différentes configurations de clés primaires :

<!-- doc-snippet: skip -->
```typescript
// Single column with auto-increment (default)
{
  primaryKey: 'id',
  primaryKeyType: 'number'
}

// UUID primary key
{
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
}

// Custom column name
{
  primaryKey: 'user_id',
  primaryKeyType: 'number'
}

// String-based ID
{
  primaryKey: 'slug',
  primaryKeyType: 'string'
}

// Composite primary key
{
  primaryKey: ['tenant_id', 'user_id'],
  primaryKeyType: 'number'
}
```

### Travailler avec les clés composites {#working-with-composite-keys}

```typescript standalone
import type { Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const keySchema = z.object({ tenant_id: z.number().int(), user_id: z.number().int() })
type Key = z.infer<typeof keySchema>
interface Database { tenant_users: Key }

async function removeMember(db: Kysely<Database>, key: Key, peers: Key[]) {
  const members = createRepositoryFactory(db).create<'tenant_users', Key, Key>({
    tableName: 'tenant_users',
    primaryKey: ['tenant_id', 'user_id'],
    mapRow: row => row,
    schemas: { create: zodAdapter(keySchema) }
  })
  const previous = await members.findById(key)
  if (previous) await members.delete(key)
  return members.findByIds(peers)
}
```

### extractPrimaryKey {#extractprimarykey}

Extrait la valeur de clé primaire d'une ligne ou d'une entité — un scalaire pour les clés à colonne unique, un objet pour les clés composites :

```typescript
import { extractPrimaryKey } from '@kysera/repository'

extractPrimaryKey({ id: 1, name: 'Alice' }, { columns: 'id', type: 'number' })
// 1

extractPrimaryKey(
  { tenant_id: 1, user_id: 42, role: 'admin' },
  { columns: ['tenant_id', 'user_id'], type: 'number' }
)
// { tenant_id: 1, user_id: 42 }
```

## Sécurité des colonnes dynamiques {#dynamic-column-safety}

Les méthodes de repository qui acceptent des noms de colonnes dynamiques (conditions de `find`, chaînes `orderBy`, `selectWhere`, …) les valident avant qu'ils n'atteignent le SQL. L'interface de garde est exportée pour être utilisée dans du code de requête personnalisé :

```typescript
import {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from '@kysera/repository'
import type { ColumnValidationOptions } from '@kysera/repository'

// Reject anything that is not a plain SQL identifier
assertValidIdentifier('created_at', 'orderBy column') // OK
assertValidIdentifier('name desc', 'orderBy column') // throws

// Strict whitelist check for condition keys
validateColumnNames({ name: 'Alice' }, new Set(['id', 'name', 'email'])) // OK
validateColumnNames({ evil: '1' }, new Set(['id', 'name'])) // throws

// Combined helper used by table operations:
// - with options.allowedColumns: strict whitelist membership
// - without: identifier-shape check on every key
validateConditions(conditions, pkConfig, {
  allowedColumns: new Set(['id', 'name', 'email'])
})

// Derive a minimal whitelist from a PrimaryKeyConfig
const allowed = getAllowedColumnsFromPkConfig({
  columns: ['tenant_id', 'user_id'],
  type: 'number'
})
// Set { 'tenant_id', 'user_id' }
```

`ColumnValidationOptions` correspond à `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` — la validation est activée par défaut et suffisamment légère pour être conservée en production. Les valeurs dynamiques de `orderBy` qui ne sont pas de simples identifiants (par exemple `'name desc'`) lèvent une exception au lieu d'être envoyées à la base de données, ce qui intercepte également le mode de défaillance de SQLite où une telle valeur serait traitée comme un littéral de chaîne.

## Pattern CQRS-lite {#cqrs-lite-pattern}

Utilisez `orm.createContext()` et `orm.transaction()` pour combiner les patterns Repository (écritures avec validation) et DAL (lectures complexes) :

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries for complex reads
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .innerJoin('posts', 'posts.user_id', 'users.id')
    .innerJoin('comments', 'comments.post_id', 'posts.id')
    .select([
      'users.id',
      'users.name',
      eb => eb.fn.count('posts.id').as('post_count'),
      eb => eb.fn.count('comments.id').as('comment_count')
    ])
    .where('users.id', '=', userId)
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirst()
)

// Mix patterns in transaction
const result = await orm.transaction(async ctx => {
  // Bind the write to the same transaction as the DAL read.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({
    email: 'test@example.com',
    name: 'Test User'
  })

  // DAL for complex reads (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

**Avantages :**

- Repository pour les opérations CRUD avec validation et sûreté de typage
- DAL pour les requêtes complexes avec toute la flexibilité de Kysely
- Plugins partagés entre les deux patterns (suppression logique, RLS, etc.)
- Transaction unique pour garantir la cohérence

## Contrôle de la validation {#validation-control}

La validation des repositories est contrôlée **par repository** via des options de configuration — les variables d'environnement ne modifient jamais le comportement des repositories créés par une fabrique :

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
  const factory = createRepositoryFactory(db)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      entity: zodAdapter(UserSchema),
      create: zodAdapter(CreateUserSchema)
    },
    validationStrategy: 'strict',
    validateDbResults: true
  })
}
```

- La **validation des entrées** (`create`, `update` et leurs variantes en masse) s'exécute via `schemas.create` / `schemas.update`, sauf si `validationStrategy: 'none'` est défini.
- La **validation des sorties** réanalyse les lignes mappées avec `schemas.entity`, uniquement lorsque `validateDbResults` vaut `true`. Sa valeur par défaut est déduite de `NODE_ENV` lors de la création du repository (`'development'` → activée, toute autre valeur → désactivée).

La variable d'environnement `KYSERA_VALIDATION_MODE` affecte **uniquement** les utilitaires autonomes `shouldValidate()` et `createValidator().validateConditional()` — elle n'est jamais consultée par les repositories créés par une fabrique :

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Prise en charge des bases de données {#database-support}

| Fonctionnalité | PostgreSQL   | MySQL                              | SQLite       |
| -------------- | ------------ | ---------------------------------- | ------------ |
| RETURNING      | Natif        | Émulé (insertion + relecture)      | Natif        |
| Insertion en masse | Requête unique | Ligne par ligne dans une transaction | Requête unique |
| Clés composites | ✓           | ✓                                  | ✓            |
| UUID           | ✓            | ✓                                  | ✓            |
| Pagination     | LIMIT/OFFSET | LIMIT/OFFSET                       | LIMIT/OFFSET |

**Remarques :**

- Pour les insertions et mises à jour classiques d'un repository MySQL, Kysera relit les enregistrements par clé primaire (en utilisant `insertId` pour les clés auto-incrémentées). Ce comportement ne s'applique pas aux [utilitaires d'upsert](#upsert-helpers) ni à `atomicStatusTransition`.
- Les insertions en masse sous MySQL s'exécutent ligne par ligne dans une transaction automatique et sont annulées dans leur ensemble en cas d'échec — voir le [comportement de `bulkCreate`](#batch-operations).
- `'mssql'` est accepté comme valeur de `DialectConfig`, mais les opérations de repository ne contiennent aucun chemin de code spécifique à MSSQL (en particulier, aucune gestion de la clause OUTPUT).
- `paginate()` et `paginateCursor()` émettent toujours `ORDER BY`, en définissant par défaut `orderBy` sur la première colonne de clé primaire lorsqu'il n'est pas fourni. `find({ limit, offset })` n'ajoute aucun tri par défaut — passez `orderBy` ou `sort` pour obtenir des pages déterministes.
- Les valeurs booléennes sont retournées telles que le pilote les fournit (par exemple `1`/`0` sur MySQL et SQLite) — Kysera n'effectue aucune normalisation ; convertissez-les dans `mapRow` si votre entité utilise `boolean`.
- Toutes les bases de données prennent en charge les clés primaires composites.

Voir [Factory](/fr/docs/api/repository/factory), [Validation](/fr/docs/api/repository/validation) et [Types](/fr/docs/api/repository/types) pour plus de détails.
