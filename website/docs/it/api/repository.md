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
description: "Riferimento API del pacchetto per il pattern Repository"
slug: "/it/docs/api/repository"
locale: "it"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Implementazione type-safe del pattern repository con un design indipendente dalla libreria di validazione. Supporta Zod, Valibot, TypeBox o la validazione TypeScript nativa.

## Installazione {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Panoramica {#overview}

**Dipendenze:** @kysera/executor, @kysera/dal, @kysera/core
**Dipendenze peer:** kysely >=0.29.0, zod ^4.3.6 (opzionale)

:::tip{title="Livello di esecuzione unificato"}
`@kysera/repository` utilizza `@kysera/executor` internamente per la gestione dei plugin. I plugin funzionano tramite l'intercettazione delle query (`interceptQuery`) e le estensioni dei repository (`extendRepository`). Gli interceptor di query si applicano sia al pattern Repository sia al pattern DAL. Le estensioni dei repository funzionano solo con il pattern Repository.
:::

## Esportazioni principali {#core-exports}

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

:::note{title="Errori degli operatori"}
`InvalidOperatorError` viene lanciato per nomi di operatori sconosciuti (ad es. `$regex`),
mentre `InvalidOperatorValueError` viene lanciato quando un operatore valido riceve un
valore malformato (`$in` senza un array, `$between` senza una tupla di due elementi,
un operatore per stringhe con un valore non stringa, `$isNull` con un valore non booleano).
Entrambi falliscono in modo esplicito invece di ignorare silenziosamente il filtro, cosa che restituirebbe
l'intera tabella. Consulta [Operatori di query](/it/docs/api/repository/operators#error-handling).
:::

| Esportazione | Scopo |
| --- | --- |
| `normalizeSchema` | Normalizza qualsiasi oggetto simile a uno schema in ValidationSchema. |
| `ValidationIssue` | Dettagli del problema di validazione |
| `isOperatorObject` | Verifica se un valore è un oggetto operatore (ha chiavi con prefisso $) |
| `isValidOperator` | Verifica se una chiave è un operatore valido |
| `isLogicalOperator` | Verifica se una chiave è un operatore logico (`$or`, `$and`) |
| `hasOperators` | Verifica se la clausola where usa operatori (rispetto alla semplice uguaglianza) |
| `validateOperators` | Valida tutti gli operatori in una clausola where |
| `extractColumns` | Estrae i nomi delle colonne da una clausola where (per la validazione) |
| `applyCondition` | Analizza un valore di condizione e lo applica a un query builder |
| `applyWhereClause` | Applica una clausola where (con supporto `$or`/`$and`) a un expression builder |
| `ALL_OPERATORS` | Tutti gli operatori validi (per la validazione) |
| `COMPARISON_OPERATORS` | Tutti gli operatori di confronto supportati |
| `ARRAY_OPERATORS` | Tutti gli operatori per array supportati |
| `STRING_OPERATORS` | Tutti gli operatori per stringhe supportati |
| `NULL_OPERATORS` | Tutti gli operatori per valori null supportati |
| `RANGE_OPERATORS` | Operatore di intervallo |
| `LOGICAL_OPERATORS` | Operatori logici |
| `SortSpec` | Specifica di ordinamento singola |
| `ComparisonOperators` | Operatori di confronto per valori numerici e confrontabili |
| `ArrayOperators` | Operatori per array per query IN/NOT IN |
| `StringOperators` | Operatori di pattern per stringhe |
| `NullOperators` | Operatori di verifica per valori null |
| `RangeOperator` | Operatore di intervallo per query BETWEEN |
| `FieldOperators` | Tutti gli operatori combinati per il valore di un campo |

## createRepositoryFactory {#createrepositoryfactory}

Crea una factory tipizzata di repository che fornisce metodi per creare singoli repository.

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

:::note{title="DialectConfig è deprecato"}
`DialectConfig` è un wrapper legacy intorno all'unione `Dialect` ed è mantenuto per
retrocompatibilità. Per il nuovo codice, importa `Dialect` da `@kysera/core`
quando hai bisogno del tipo di dialetto vero e proprio.
:::

**Opzione Schema:**

L'opzione `schema` abilita il supporto agli schemi PostgreSQL per applicazioni multi-tenant o separazione dei domini:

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

### Esempio con Zod {#example-with-zod}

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

### Esempio con l'adapter nativo (nessuna validazione) {#example-with-native-adapter-no-validation}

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

## Metodi del repository {#repository-methods}

Tutti i metodi del repository sono type-safe e si integrano con la libreria di validazione configurata (Zod, Valibot, TypeBox o TypeScript nativo).

### Operazioni su singolo record {#single-record-operations}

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

**Integrazione della validazione:**

I metodi `create` e `update` validano automaticamente l'input utilizzando gli schemi configurati:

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

### Operazioni batch {#batch-operations}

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

**Comportamento di `bulkCreate`:**

- **PostgreSQL/SQLite:** Utilizza un'unica query `INSERT ... RETURNING` per maggiore efficienza.
- **MySQL:** Inserisce i record uno alla volta all'interno di una transazione automatica (MySQL non supporta `RETURNING`). Se un inserimento fallisce, viene eseguito il rollback dell'intero batch.

**Comportamento di `bulkUpdate`:**

- Gli aggiornamenti vengono elaborati **sequenzialmente** (uno alla volta, non in parallelo).
- Se un record non viene trovato, viene lanciato immediatamente un `NotFoundError` e gli aggiornamenti rimanenti vengono saltati.
- Per garantire l'atomicità, racchiudi in una transazione: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — la callback deve usare un repository associato alla transazione (le chiamate sul repository esterno escono dalla transazione e, a partire da kysely 0.29, causano un deadlock su SQLite a connessione singola)

### Operazioni di query {#query-operations}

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

### find() avanzato con operatori {#enhanced-find-with-operators}

Il metodo `find()` supporta operatori di query in stile MongoDB per filtraggio avanzato, ordinamento e selezione delle colonne:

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

**Operatori supportati:**

| Operatore | Descrizione | Esempio |
|----------|-------------|---------|
| `$eq` | Uguale a | `{ status: { $eq: 'active' } }` |
| `$ne` | Diverso da | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Maggiore di | `{ age: { $gt: 18 } }` |
| `$gte` | Maggiore o uguale a | `{ age: { $gte: 18 } }` |
| `$lt` | Minore di | `{ price: { $lt: 100 } }` |
| `$lte` | Minore o uguale a | `{ price: { $lte: 100 } }` |
| `$in` | Valore nell'array | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Valore non nell'array | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Pattern SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE case-insensitive (tutti i dialetti) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Contiene la sottostringa | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Inizia con | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Termina con | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Valore compreso nell'intervallo | `{ price: { $between: [10, 100] } }` |
| `$isNull` | È NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | È NOT NULL | `{ email: { $isNotNull: true } }` |
| `$or` | OR logico | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | AND logico | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Semantica NULL di MongoDB"}
`$ne` e `$nin` seguono la semantica di MongoDB: le righe in cui la colonna è `NULL`
**corrispondono**. Kysera li compila in `(col <> ? OR col IS NULL)` e
`(col NOT IN (...) OR col IS NULL)` — il semplice SQL `<>` / `NOT IN` scarterebbe
silenziosamente le righe NULL. Per escludere anche i NULL, aggiungi `null` all'elenco
(`$nin: [x, null]`) oppure combina con `$isNotNull: true`. Simmetricamente,
`$in: [x, null]` corrisponde alle righe NULL e `$ne: null` viene compilato in `IS NOT NULL`.
:::

**Esempi:**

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

**Gestione dei valori Null:**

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

**Combinazione di operatori:**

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

### Paginazione {#pagination}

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

### Supporto alle transazioni {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Crea più repository contemporaneamente per il supporto alle transazioni. Questo helper fornisce un pattern pulito per gestire più repository con un executor condiviso.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Esempio {#example}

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

Crea un contenitore di plugin (repository manager) con supporto ai plugin. Nonostante il nome, `createORM` non è un ORM tradizionale: è un contenitore di plugin leggero che gestisce i repository e fornisce un'esecuzione unificata dei plugin tramite `@kysera/executor`.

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

:::note{title="Tipo dichiarato vs tipo a runtime"}
`PluginOrm.executor` (e l'executor passato alle factory dei repository) è
dichiarato come semplice `Kysely<DB>` in modo che il codice tipizzato Kysely esistente lo accetti senza
cast. A runtime è l'executor compatibile con i plugin creato da
`createExecutor()` — usa `isKyseraExecutor()` / `getPlugins()` da
`@kysera/executor` per ispezionarlo.
:::

**Parametri:**

- `db` - Istanza del database Kysely o KyseraExecutor (se viene passato un executor, vengono usati i suoi plugin)
- `plugins` - Array opzionale di plugin da applicare (uniti ai plugin dell'executor se viene passato un executor)

**Restituisce:** `Promise<PluginOrm<DB>>` - Contenitore di plugin con executor e factory di repository

**Che cos'è createORM?**

`createORM` è un **contenitore di plugin** e **repository manager**, non un ORM tradizionale. Fornisce:

- Inizializzazione dei plugin e gestione del ciclo di vita
- Intercettazione unificata delle query tra i repository
- Factory di repository con estensioni dei plugin
- Supporto alle transazioni sia per il pattern Repository sia per il pattern DAL

**Come funziona:**

1. Crea un executor compatibile con i plugin usando `createExecutor(db, plugins)` da `@kysera/executor`
2. I plugin vengono validati, le dipendenze vengono risolte e inizializzate
3. Gli interceptor di query (`interceptQuery`) si applicano automaticamente tramite la funzione `applyPlugins`
4. Le estensioni dei repository (`extendRepository`) aggiungono metodi personalizzati durante `createRepository`
5. Fornisce `createContext()` per l'integrazione DAL e `transaction()` per pattern CQRS-lite

### Esempio di base {#basic-example}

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

### Pattern CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Combina Repository (per le scritture con validazione) e DAL (per le letture complesse) nella stessa transazione:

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

### Avanzato: Pattern con Executor condiviso {#advanced-shared-executor-pattern}

Per il massimo controllo e riusabilità, crea prima un executor e condividilo tra i pattern Repository e DAL:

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

**Vantaggi dell'executor condiviso:**

- Unica fonte di verità per la configurazione dei plugin
- Gli interceptor di query funzionano in modo coerente sia nel Repository sia nel DAL
- Prestazioni migliori (i plugin vengono inizializzati una sola volta)
- Test più semplici (basta fare il mock dell'executor una sola volta)

## Adapter di validazione {#validation-adapters}

Kysera Repository supporta più librerie di validazione tramite adapter. Questo elimina il vendor lock-in e ti permette di scegliere la tua libreria di validazione preferita.

### Interfaccia ValidationSchema {#validationschema-interface}

Tutti gli adapter implementano questa interfaccia unificata:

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

Nessuna validazione a runtime — solo type casting. Usalo quando ti fidi delle tue sorgenti dati.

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

Crea il tuo adapter di validazione a partire da una semplice funzione di validazione:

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

Funzione helper semplificata per creare un singolo repository con plugin. È un wrapper di convenienza intorno a `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Esempio di base {#basic-example-1}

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

**Quando usarlo:**

- Configurazione semplice di un singolo repository con plugin
- Non hai bisogno dell'integrazione DAL
- Vuoi ridurre al minimo il boilerplate

**Usa invece `createORM()` quando:**

- Crei più repository con plugin condivisi
- Hai bisogno dell'integrazione DAL (`createContext`, `transaction`)
- Vuoi il supporto al pattern CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Classe base astratta per i repository che necessitano di una gestione pulita delle transazioni tramite il cambio di executor.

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

### Esempio d'uso {#example-usage}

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

**Vantaggi:**

- API pulita: nessun parametro `executor` in ogni metodo
- Type-safe: `withExecutor()` restituisce lo stesso tipo di repository con tutti i metodi
- Preserva l'istanza: le proprietà e i metodi personalizzati vengono mantenuti

## Helper di Upsert {#upsert-helpers}

`upsert` e `upsertMany` eseguono `INSERT ... ON CONFLICT (...) DO UPDATE` su PostgreSQL e SQLite. Usa una chiave primaria o un vincolo univoco come target di conflitto. L'opzione `returning: true` richiede una versione del database che supporti `RETURNING`.

`ON DUPLICATE KEY UPDATE` di MySQL può corrispondere a qualsiasi indice univoco e non può esprimere il target di conflitto esplicito richiesto da questi helper. Non utilizzare nessuno dei due helper con MySQL o SQL Server. Se la tua applicazione MySQL accetta intenzionalmente qualsiasi chiave univoca corrispondente, utilizza direttamente `onDuplicateKeyUpdate()` di Kysely.

### upsert {#upsert}

Passa un'istanza o transazione Kysely, il nome della tabella, una riga e un set di opzioni. Le colonne di input utilizzano il tipo `Insertable` di Kysely. Il risultato utilizza `Selectable`, in modo che le colonne generate abbiano i relativi tipi di lettura dal database.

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

| Opzione | Comportamento |
| --- | --- |
| `conflictColumns` | Array obbligatorio di nomi di colonne, in una chiave composta se necessario. |
| `updateColumns` | Fornisci una lista non vuota per limitare gli aggiornamenti. Per impostazione predefinita, vengono aggiornate tutte le colonne fornite tranne le colonne di conflitto. |
| `returning` | Predefinito a `false`, che risolve a `undefined`. Passa `true` per richiedere la riga inserita o aggiornata. |

### upsertMany {#upsertmany}

Passa un array di righe con la stessa struttura. Per impostazione predefinita la prima riga determina quali colonne vengono aggiornate, escludendo il target di conflitto. Ogni aggiornamento legge i propri valori dalla riga `excluded` corrispondente. Usa `updateColumns` per specificare esplicitamente un elenco condiviso.

| Opzioni | Tipo restituito | Input vuoto |
| --- | --- | --- |
| `returning` omesso o `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Esempi di Upsert {#upsert-examples}

Questo esempio presuppone un vincolo univoco su `users.email`.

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

Usa una chiave univoca in `where` e fornisci lo stato corrente richiesto e quello di destinazione. L'`UPDATE` condizionale si applica solo alle righe nello stato atteso. Un `where` troppo ampio può modificare più righe anche se l'helper ne restituisce solo una.

Per impostazione predefinita l'helper utilizza `UPDATE ... RETURNING`. Un risultato `null` significa che non è stata restituita alcuna riga: la chiave potrebbe essere mancante oppure il suo stato potrebbe essere già cambiato. In Kysera 0.10.7, `returning: false` controlla prima il conteggio delle righe interessate. Se l'aggiornamento non ha modificato alcuna riga, l'helper restituisce `null` senza eseguire una lettura. Altrimenti legge la riga usando la stessa chiave e lo stato di destinazione. Lo stato di destinazione ha la precedenza su un campo in conflitto in `additionalUpdates`. Un'altra modifica può verificarsi tra queste due istruzioni: usa una transazione quando lo stato restituito e le operazioni successive devono essere coerenti.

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

La tabella seguente utilizza una chiave primaria su `id`. Ripetere lo stesso tentativo di acquisizione su una riga già in stato `processing` non può vincere l'aggiornamento condizionale.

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

Questo protegge una transizione di stato nel database. Per un'operazione esterna come l'invio di un pagamento, utilizza anche una chiave di idempotenza o un outbox transazionale.

## TableOperations {#tableoperations}

Interfaccia di basso livello per le operazioni sul database. È utilizzata internamente da `createBaseRepository`, ma può essere usata direttamente per implementazioni di repository personalizzati.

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

**Supporto per gli schema:**

Quando viene fornito `options.schema`, tutte le query vengono automaticamente delimitate a quello schema PostgreSQL usando `.withSchema()` di Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Esempio: Repository personalizzato {#example-custom-repository}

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

### Esempio: Multi-tenant con schema {#example-multi-tenant-with-schema}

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

## Interfaccia BaseRepository {#baserepository-interface}

L'interfaccia principale del repository implementata da tutti i repository:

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

## Integrazione dei plugin {#plugin-integration}

### Tipi di plugin {#plugin-types}

I plugin possono fornire due tipi di funzionalità:

1. **Intercettori di query** (`interceptQuery`) - Modificano le query prima dell'esecuzione
   - Esempi: filtro soft-delete, policy RLS
   - Funzionano sia con il pattern Repository sia con il pattern DAL
   - Applicati automaticamente dall'executor consapevole dei plugin

2. **Estensioni del repository** (`extendRepository`) - Aggiungono metodi ai repository
   - Esempi: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Funzionano solo con il pattern Repository
   - Applicati da `createORM` durante la creazione del repository

### Flusso di esecuzione dei plugin {#plugin-execution-flow}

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

### Lavorare con l'executor {#working-with-executor}

Puoi accedere all'executor sottostante dal manager dei repository:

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

### Propagazione dei plugin nelle transazioni {#transaction-plugin-propagation}

I plugin si propagano automaticamente attraverso le transazioni:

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

## Tipi di chiave primaria {#primary-key-types}

Kysera Repository supporta diverse configurazioni di chiave primaria:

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

### Lavorare con chiavi composte {#working-with-composite-keys}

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

Estrae il valore della chiave primaria da una riga o entità — uno scalare per le chiavi
a colonna singola, un oggetto per le chiavi composte:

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

## Sicurezza delle colonne dinamiche {#dynamic-column-safety}

I metodi del repository che accettano nomi di colonne dinamici (condizioni di `find`,
stringhe `orderBy`, `selectWhere`, …) li validano prima che raggiungano SQL. La
superficie di guardia è esportata per l'uso nel codice di query personalizzato:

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

`ColumnValidationOptions` è `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }`
— la validazione è attiva per impostazione predefinita ed è abbastanza leggera da poter restare abilitata in produzione.
Valori `orderBy` dinamici che non sono identificatori semplici (es. `'name desc'`)
generano un'eccezione invece di essere inviati al database, il che intercetta anche la modalità di errore
di SQLite in cui tale valore verrebbe trattato come un letterale stringa.

## Pattern CQRS-lite {#cqrs-lite-pattern}

Usa `orm.createContext()` e `orm.transaction()` per combinare i pattern Repository (scritture con validazione) e DAL (letture complesse):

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

**Vantaggi:**

- Repository per operazioni CRUD con validazione e type safety
- DAL per query complesse con tutta la flessibilità di Kysely
- Plugin condivisi tra entrambi i pattern (soft-delete, RLS, ecc.)
- Un'unica transazione per garantire la coerenza

## Controllo della validazione {#validation-control}

La validazione del repository è controllata **per singolo repository** tramite opzioni di configurazione —
le variabili d'ambiente non modificano mai il comportamento dei repository creati tramite factory:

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

- La **validazione dell'input** (`create`, `update` e varianti bulk) viene eseguita tramite
  `schemas.create` / `schemas.update`, a meno che non sia impostato `validationStrategy: 'none'`.
- La **validazione dell'output** ri-analizza le righe mappate con `schemas.entity`, solo quando
  `validateDbResults` è `true`. Il valore predefinito deriva da `NODE_ENV` al momento della
  creazione del repository (`'development'` → attivo, qualsiasi altro valore → disattivo).

La variabile d'ambiente `KYSERA_VALIDATION_MODE` influisce **solo** sugli helper
standalone `shouldValidate()` e `createValidator().validateConditional()`
— non viene mai consultata dai repository creati tramite factory:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Supporto database {#database-support}

| Funzionalità    | PostgreSQL    | MySQL                             | SQLite        |
| --------------- | ------------- | --------------------------------- | ------------- |
| RETURNING       | Nativo        | Emulato (inserimento + rilettura) | Nativo        |
| Bulk Insert     | Query singola | Riga per riga in una transazione  | Query singola |
| Chiavi composte | ✓             | ✓                                 | ✓             |
| UUID            | ✓             | ✓                                 | ✓             |
| Paginazione     | LIMIT/OFFSET  | LIMIT/OFFSET                      | LIMIT/OFFSET  |

**Note:**

- Per i normali inserimenti e aggiornamenti dei repository MySQL, Kysera rilegge i record per chiave primaria (usando `insertId` per le chiavi auto-increment). Questo comportamento non si applica agli [helper di upsert](#upsert-helpers) né a `atomicStatusTransition`.
- I bulk insert su MySQL vengono eseguiti riga per riga all'interno di una transazione automatica e vengono annullati nel complesso in caso di errore — vedi il [comportamento di `bulkCreate`](#batch-operations).
- `'mssql'` è accettato come valore di `DialectConfig`, ma le operazioni del repository non contengono percorsi di codice specifici per MSSQL (in particolare, nessuna gestione della clausola OUTPUT).
- `paginate()` e `paginateCursor()` emettono sempre `ORDER BY`, impostando in modo predefinito `orderBy` sulla prima colonna della chiave primaria quando non viene fornito. `find({ limit, offset })` non aggiunge alcun ordinamento predefinito — passa `orderBy` o `sort` per ottenere pagine deterministiche.
- I valori booleani vengono restituiti così come li fornisce il driver (es. `1`/`0` su MySQL e SQLite) — Kysera non esegue alcuna normalizzazione; convertili in `mapRow` se la tua entità usa `boolean`.
- Tutti i database supportano le chiavi primarie composte.

Vedi [Factory](/it/docs/api/repository/factory), [Validazione](/it/docs/api/repository/validation) e [Tipi](/it/docs/api/repository/types) per maggiori dettagli.
