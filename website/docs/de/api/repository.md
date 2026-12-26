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
description: "API-Referenz für das Repository-Pattern-Paket"
slug: "/de/docs/api/repository"
locale: "de"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Typsichere Implementierung des Repository-Patterns mit validierungsunabhängigem Design. Unterstützt Zod, Valibot, TypeBox oder native TypeScript-Validierung.

## Installation {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Überblick {#overview}

**Abhängigkeiten:** @kysera/executor, @kysera/dal, @kysera/core
**Peer-Abhängigkeiten:** kysely >=0.29.0, zod ^4.3.6 (optional)

:::tip{title="Einheitliche Ausführungsschicht"}
`@kysera/repository` verwendet unter der Haube `@kysera/executor` für die Plugin-Verwaltung. Plugins arbeiten über Abfrage-Interception (`interceptQuery`) und Repository-Erweiterungen (`extendRepository`). Query-Interzeptoren gelten sowohl für das Repository- als auch für das DAL-Pattern. Repository-Erweiterungen funktionieren nur mit dem Repository-Pattern.
:::

## Kern-Exporte {#core-exports}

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

:::note{title="Operatorfehler"}
`InvalidOperatorError` wird bei unbekannten Operatornamen (z. B. `$regex`)
ausgelöst, während `InvalidOperatorValueError` ausgelöst wird, wenn ein gültiger
Operator einen ungültigen Wert erhält (`$in` ohne Array, `$between` ohne
Zwei-Elemente-Tupel, ein String-Operator mit einem Nicht-String, `$isNull` mit
einem Nicht-Boolean). Beide schlagen explizit fehl, anstatt den Filter stillschweigend
zu verwerfen, was die gesamte Tabelle zurückgeben würde. Siehe
[Abfrage-Operatoren](/de/docs/api/repository/operators#error-handling).
:::

| Export | Zweck |
| --- | --- |
| `normalizeSchema` | Jedes schemaähnliche Objekt zu ValidationSchema normalisieren. |
| `ValidationIssue` | Details zu Validierungsproblemen |
| `isOperatorObject` | Prüfen, ob ein Wert ein Operator-Objekt ist (hat Schlüssel mit `$`-Präfix) |
| `isValidOperator` | Prüfen, ob ein Schlüssel ein gültiger Operator ist |
| `isLogicalOperator` | Prüfen, ob ein Schlüssel ein logischer Operator ist (`$or`, `$and`) |
| `hasOperators` | Prüfen, ob eine `where`-Klausel Operatoren verwendet (im Gegensatz zu einfacher Gleichheit) |
| `validateOperators` | Alle Operatoren in einer `where`-Klausel validieren |
| `extractColumns` | Spaltennamen aus einer `where`-Klausel extrahieren (zur Validierung) |
| `applyCondition` | Einen Bedingungswert parsen und auf einen Query-Builder anwenden |
| `applyWhereClause` | Eine `where`-Klausel (mit `$or`/`$and`-Unterstützung) auf einen Expression-Builder anwenden |
| `ALL_OPERATORS` | Alle gültigen Operatoren (zur Validierung) |
| `COMPARISON_OPERATORS` | Alle unterstützten Vergleichsoperatoren |
| `ARRAY_OPERATORS` | Alle unterstützten Array-Operatoren |
| `STRING_OPERATORS` | Alle unterstützten String-Operatoren |
| `NULL_OPERATORS` | Alle unterstützten Null-Operatoren |
| `RANGE_OPERATORS` | Bereichsoperator |
| `LOGICAL_OPERATORS` | Logische Operatoren |
| `SortSpec` | Einzelne Sortierspezifikation |
| `ComparisonOperators` | Vergleichsoperatoren für numerische und vergleichbare Werte |
| `ArrayOperators` | Array-Operatoren für IN/NOT IN-Abfragen |
| `StringOperators` | String-Musteroperatoren |
| `NullOperators` | Operatoren zur Null-Prüfung |
| `RangeOperator` | Bereichsoperator für BETWEEN-Abfragen |
| `FieldOperators` | Alle Operatoren kombiniert für einen Feldwert |

## createRepositoryFactory {#createrepositoryfactory}

Erstellt eine typisierte Repository-Factory, die Methoden zum Erstellen einzelner Repositories bereitstellt.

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

:::note{title="DialectConfig ist veraltet"}
`DialectConfig` ist ein Legacy-Wrapper um die `Dialect`-Union und wird aus
Gründen der Abwärtskompatibilität beibehalten. Importieren Sie in neuem Code
`Dialect` aus `@kysera/core`, wenn Sie den Dialekttyp selbst benötigen.
:::

**Schema-Option:**

Die Option `schema` aktiviert die Unterstützung für PostgreSQL-Schemas in mandantenfähigen Anwendungen oder zur Domänentrennung:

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

### Beispiel mit Zod {#example-with-zod}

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

### Beispiel mit nativem Adapter (ohne Validierung) {#example-with-native-adapter-no-validation}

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

## Repository-Methoden {#repository-methods}

Alle Repository-Methoden sind typsicher und integrieren sich mit Ihrer konfigurierten Validierungsbibliothek (Zod, Valibot, TypeBox oder natives TypeScript).

### Operationen für einzelne Datensätze {#single-record-operations}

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

**Validierungsintegration:**

Die Methoden `create` und `update` validieren Eingaben automatisch anhand Ihrer konfigurierten Schemas:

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

### Batch-Operationen {#batch-operations}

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

**Verhalten von `bulkCreate`:**

- **PostgreSQL/SQLite:** Verwendet aus Effizienzgründen eine einzelne `INSERT ... RETURNING`-Abfrage.
- **MySQL:** Fügt Datensätze einzeln innerhalb einer automatischen Transaktion ein (MySQL unterstützt `RETURNING` nicht). Schlägt ein Insert fehl, wird der gesamte Batch zurückgerollt.

**Verhalten von `bulkUpdate`:**

- Aktualisierungen werden **sequenziell** verarbeitet (eine nach der anderen, nicht parallel).
- Wird ein Datensatz nicht gefunden, wird sofort ein `NotFoundError` ausgelöst und die verbleibenden Aktualisierungen werden übersprungen.
- Für Atomarität in eine Transaktion einbetten: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — der Callback muss ein an die Transaktion gebundenes Repository verwenden (Aufrufe auf dem äußeren Repository entkommen der Transaktion und führen seit kysely 0.29 bei SQLite mit einzelner Verbindung zu einem Deadlock).

### Abfrageoperationen {#query-operations}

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

### Erweitertes find() mit Operatoren {#enhanced-find-with-operators}

Die Methode `find()` unterstützt Abfrage-Operatoren im MongoDB-Stil für erweitertes Filtern, Sortieren und die Spaltenauswahl:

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

**Unterstützte Operatoren:**

| Operator | Beschreibung | Beispiel |
|----------|-------------|---------|
| `$eq` | Gleich | `{ status: { $eq: 'active' } }` |
| `$ne` | Ungleich | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Größer als | `{ age: { $gt: 18 } }` |
| `$gte` | Größer als oder gleich | `{ age: { $gte: 18 } }` |
| `$lt` | Kleiner als | `{ price: { $lt: 100 } }` |
| `$lte` | Kleiner als oder gleich | `{ price: { $lte: 100 } }` |
| `$in` | Wert im Array | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Wert nicht im Array | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | SQL-LIKE-Muster | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | Groß-/Kleinschreibung-unabhängiges LIKE (alle Dialekte) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Enthält Teilstring | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Beginnt mit | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Endet mit | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Wert im Bereich | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Ist NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Ist NOT NULL | `{ email: { $isNotNull: true } }` |
| `$or` | Logisches ODER | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | Logisches UND | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="MongoDB-NULL-Semantik"}
`$ne` und `$nin` folgen der MongoDB-Semantik: Zeilen, bei denen die Spalte `NULL`
ist, **passen**. Kysera kompiliert sie zu `(col <> ? OR col IS NULL)` bzw.
`(col NOT IN (...) OR col IS NULL)` — reines SQL `<>` / `NOT IN` würde
NULL-Zeilen stillschweigend verwerfen. Um auch NULL-Werte auszuschließen, fügen
Sie `null` zur Liste hinzu (`$nin: [x, null]`) oder kombinieren Sie mit
`$isNotNull: true`. Symmetrisch dazu passt `$in: [x, null]` auf NULL-Zeilen, und
`$ne: null` wird zu `IS NOT NULL` kompiliert.
:::

**Beispiele:**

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

**Null-Behandlung:**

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

**Operatoren kombinieren:**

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

### Paginierung {#pagination}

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

### Transaktionsunterstützung {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Erstellt mehrere Repositories auf einmal mit Transaktionsunterstützung. Dieser Helper bietet ein sauberes Muster zur Verwaltung mehrerer Repositories mit einem gemeinsamen Executor.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Beispiel {#example}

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

Erstellt einen Plugin-Container (Repository-Manager) mit Plugin-Unterstützung. Trotz seines Namens ist `createORM` kein traditionelles ORM – es ist ein leichtgewichtiger Plugin-Container, der Repositories verwaltet und über `@kysera/executor` eine einheitliche Plugin-Ausführung bereitstellt.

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

:::note{title="Deklarierter vs. Laufzeittyp"}
`PluginOrm.executor` (und der an Repository-Factories übergebene Executor) ist
als einfaches `Kysely<DB>` deklariert, sodass bestehender Kysely-typisierter Code
ihn ohne Casts akzeptiert. Zur Laufzeit handelt es sich um den plugin-fähigen
Executor, der von `createExecutor()` erstellt wird – verwenden Sie
`isKyseraExecutor()` / `getPlugins()` aus `@kysera/executor`, um ihn zu inspizieren.
:::

**Parameter:**

- `db` - Kysely-Datenbankinstanz oder KyseraExecutor (wenn ein Executor übergeben wird, werden dessen Plugins verwendet)
- `plugins` - Optionales Array anzuwendender Plugins (wird mit Executor-Plugins zusammengeführt, falls ein Executor übergeben wird)

**Rückgabewert:** `Promise<PluginOrm<DB>>` - Plugin-Container mit Executor und Repository-Factory

**Was ist createORM?**

`createORM` ist ein **Plugin-Container** und **Repository-Manager**, kein traditionelles ORM. Es bietet:

- Plugin-Initialisierung und Lebenszyklusverwaltung
- Einheitliche Abfrage-Interception über Repositories hinweg
- Repository-Factory mit Plugin-Erweiterungen
- Transaktionsunterstützung sowohl für das Repository- als auch für das DAL-Pattern

**Funktionsweise:**

1. Erstellt einen plugin-fähigen Executor mittels `createExecutor(db, plugins)` aus `@kysera/executor`
2. Plugins werden validiert, Abhängigkeiten aufgelöst und initialisiert
3. Query-Interzeptoren (`interceptQuery`) greifen automatisch über die Funktion `applyPlugins`
4. Repository-Erweiterungen (`extendRepository`) fügen während `createRepository` benutzerdefinierte Methoden hinzu
5. Stellt `createContext()` für die DAL-Integration und `transaction()` für CQRS-lite-Patterns bereit

### Einfaches Beispiel {#basic-example}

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

### CQRS-lite-Pattern: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Kombinieren Sie Repository (für Schreibvorgänge mit Validierung) und DAL (für komplexe Lesevorgänge) in derselben Transaktion:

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

### Fortgeschritten: Shared-Executor-Pattern {#advanced-shared-executor-pattern}

Für maximale Kontrolle und Wiederverwendbarkeit erstellen Sie zuerst einen Executor und teilen ihn zwischen Repository- und DAL-Pattern:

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

**Vorteile des gemeinsamen Executors:**

- Einzige Quelle der Wahrheit für die Plugin-Konfiguration
- Query-Interzeptoren arbeiten konsistent in Repository und DAL
- Bessere Leistung (Plugins werden nur einmal initialisiert)
- Einfacheres Testen (Executor einmal mocken)

## Validierungsadapter {#validation-adapters}

Kysera Repository unterstützt mehrere Validierungsbibliotheken über Adapter. Dies vermeidet Vendor-Lock-in und lässt Sie Ihre bevorzugte Validierungsbibliothek frei wählen.

### ValidationSchema-Schnittstelle {#validationschema-interface}

Alle Adapter implementieren diese einheitliche Schnittstelle:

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

Keine Laufzeitvalidierung – nur Typ-Casting. Verwenden Sie dies, wenn Sie Ihren Datenquellen vertrauen.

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

Erstellen Sie Ihren eigenen Validierungsadapter aus einer einfachen Validierungsfunktion:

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

Vereinfachte Hilfsfunktion zum Erstellen eines einzelnen Repositories mit Plugins. Dies ist ein praktischer Wrapper um `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Einfaches Beispiel {#basic-example-1}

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

**Wann verwenden:**

- Einfaches Setup eines einzelnen Repositories mit Plugins
- Sie benötigen keine DAL-Integration
- Sie wünschen minimalen Boilerplate-Code

**Verwenden Sie stattdessen `createORM()`, wenn:**

- Sie mehrere Repositories mit gemeinsamen Plugins erstellen
- Sie DAL-Integration (`createContext`, `transaction`) benötigen
- Sie Unterstützung für das CQRS-lite-Pattern wünschen
## ContextAwareRepository {#contextawarerepository}

Abstrakte Basisklasse für Repositories, die eine saubere Transaktionsbehandlung über den Wechsel des Executors benötigen.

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

### Anwendungsbeispiel {#example-usage}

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

**Vorteile:**

- Saubere API: Kein `executor`-Parameter in jeder Methode
- Typsicher: `withExecutor()` gibt denselben Repository-Typ mit allen Methoden zurück
- Erhält die Instanz: Benutzerdefinierte Eigenschaften und Methoden bleiben erhalten

## Upsert-Hilfsfunktionen {#upsert-helpers}

`upsert` und `upsertMany` führen auf PostgreSQL und SQLite `INSERT ... ON CONFLICT (...) DO UPDATE` aus. Verwende einen Primärschlüssel oder eine Unique-Constraint als Konfliktziel. Das optionale `returning: true` erfordert eine Datenbankversion, die `RETURNING` unterstützt.

`ON DUPLICATE KEY UPDATE` von MySQL kann auf jeden beliebigen Unique-Index zutreffen und kann daher nicht das explizite Konfliktziel ausdrücken, das diese Hilfsfunktionen voraussetzen. Verwende keine der beiden Hilfsfunktionen mit MySQL oder SQL Server. Wenn deine MySQL-Anwendung bewusst jeden passenden Unique-Schlüssel akzeptiert, verwende Kyselys `onDuplicateKeyUpdate()` direkt.

### upsert {#upsert}

Übergib eine Kysely-Instanz oder Transaktion, den Tabellennamen, einen Datensatz (Row) und eine Reihe von Optionen. Eingabespalten verwenden Kyselys `Insertable`-Typ. Das Ergebnis verwendet `Selectable`, sodass generierte Spalten ihre Datenbank-Lesetypen erhalten.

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

| Option | Verhalten |
| --- | --- |
| `conflictColumns` | Erforderliches Array von Spaltennamen, bei Bedarf für einen zusammengesetzten Schlüssel. |
| `updateColumns` | Gib eine nicht leere Liste an, um Aktualisierungen einzugrenzen. Standardmäßig werden alle angegebenen Spalten außer den Konfliktspalten aktualisiert. |
| `returning` | Standardmäßig `false`, was zu `undefined` auflöst. Übergib `true`, um den eingefügten oder aktualisierten Datensatz anzufordern. |

### upsertMany {#upsertmany}

Übergib ein Array von Datensätzen mit derselben Struktur. Standardmäßig bestimmt der erste Datensatz, welche Spalten aktualisiert werden, wobei das Konfliktziel ausgeschlossen wird. Jede Aktualisierung liest ihre Werte aus dem entsprechenden `excluded`-Datensatz. Verwende `updateColumns`, um eine gemeinsame Liste explizit festzulegen.

| Optionen | Rückgabetyp | Leere Eingabe |
| --- | --- | --- |
| `returning` weggelassen oder `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Upsert-Beispiele {#upsert-examples}

Dieses Beispiel setzt eine Unique-Constraint auf `users.email` voraus.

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

Verwende einen eindeutigen Schlüssel in `where` und gib den erforderlichen aktuellen Status sowie den Zielstatus an. Das bedingte `UPDATE` gilt nur für Zeilen im erwarteten Zustand. Ein weit gefasstes `where` kann mehrere Zeilen ändern, auch wenn die Hilfsfunktion nur eine zurückgibt.

Standardmäßig verwendet die Hilfsfunktion `UPDATE ... RETURNING`. Ein Ergebnis von `null` bedeutet, dass keine Zeile zurückgegeben wurde. Möglicherweise fehlt der Schlüssel oder sein Status hat sich bereits geändert. In Kysera 0.10.7 prüft `returning: false` zuerst die Anzahl der betroffenen Zeilen. Hat das Update keine Zeilen geändert, gibt die Hilfsfunktion `null` ohne Leseabfrage zurück. Andernfalls liest sie die Zeile anhand desselben Schlüssels und des Zielstatus aus. Der Zielstatus hat Vorrang vor einem widersprüchlichen Feld in `additionalUpdates`. Zwischen diesen Anweisungen kann eine weitere Änderung auftreten. Verwende eine Transaktion, wenn der zurückgegebene Zustand und nachfolgende Operationen konsistent sein müssen.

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

Die folgende Tabelle verwendet einen Primärschlüssel auf `id`. Ein erneuter Versuch derselben Beanspruchung (Claim) für eine Zeile, die sich bereits in `processing` befindet, kann das bedingte Update nicht gewinnen.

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

Dies schützt einen Zustandsübergang in der Datenbank. Verwende für externe Operationen wie das Senden einer Zahlung zusätzlich einen Idempotenzschlüssel oder eine Transactional Outbox.

## TableOperations {#tableoperations}

Low-Level-Schnittstelle für Datenbankoperationen. Wird intern von `createBaseRepository` verwendet, kann aber auch direkt für benutzerdefinierte Repository-Implementierungen genutzt werden.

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

**Schema-Unterstützung:**

Wenn `options.schema` angegeben ist, werden alle Abfragen automatisch mithilfe von Kyselys `.withSchema()` auf dieses PostgreSQL-Schema beschränkt:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Beispiel: Benutzerdefiniertes Repository {#example-custom-repository}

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

### Beispiel: Mandantenfähigkeit mit Schema {#example-multi-tenant-with-schema}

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

## BaseRepository-Schnittstelle {#baserepository-interface}

Die zentrale Repository-Schnittstelle, die alle Repositories implementieren:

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

## Plugin-Integration {#plugin-integration}

### Plugin-Typen {#plugin-types}

Plugins können zwei Arten von Funktionalität bereitstellen:

1. **Query-Interceptors** (`interceptQuery`) – Ändern Abfragen vor der Ausführung
   - Beispiele: Soft-Delete-Filterung, RLS-Richtlinien
   - Funktionieren sowohl mit dem Repository- als auch mit dem DAL-Muster
   - Werden automatisch vom Plugin-fähigen Executor angewendet

2. **Repository-Erweiterungen** (`extendRepository`) – Fügen Repositories Methoden hinzu
   - Beispiele: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Funktionieren nur mit dem Repository-Muster
   - Werden von `createORM` während der Repository-Erstellung angewendet

### Ausführungsablauf von Plugins {#plugin-execution-flow}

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

### Arbeiten mit dem Executor {#working-with-executor}

Du kannst über den Repository-Manager auf den zugrunde liegenden Executor zugreifen:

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

### Plugin-Weitergabe in Transaktionen {#transaction-plugin-propagation}

Plugins werden automatisch über Transaktionen hinweg weitergegeben:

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

## Primärschlüsseltypen {#primary-key-types}

Kysera Repository unterstützt verschiedene Primärschlüssel-Konfigurationen:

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

### Arbeiten mit zusammengesetzten Schlüsseln {#working-with-composite-keys}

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

Extrahiert den Primärschlüsselwert aus einer Zeile oder Entität — einen Skalar für einspaltige Schlüssel, ein Objekt für zusammengesetzte Schlüssel:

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

## Sicherheit dynamischer Spalten {#dynamic-column-safety}

Repository-Methoden, die dynamische Spaltennamen akzeptieren (`find`-Bedingungen,
`orderBy`-Strings, `selectWhere`, …), validieren diese, bevor sie SQL erreichen. Die
Schutzschnittstelle wird für die Verwendung in benutzerdefiniertem Abfragecode exportiert:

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

`ColumnValidationOptions` ist `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }`
— die Validierung ist standardmäßig aktiviert und schnell genug, um auch in der Produktion aktiviert zu bleiben.
Dynamische `orderBy`-Werte, die keine reinen Bezeichner sind (z. B. `'name desc'`),
lösen eine Ausnahme aus, anstatt an die Datenbank gesendet zu werden. Dies fängt auch das Fehlerverhalten
von SQLite ab, bei dem ein solcher Wert als String-Literal behandelt würde.

## CQRS-lite-Muster {#cqrs-lite-pattern}

Verwende `orm.createContext()` und `orm.transaction()`, um Repository- (Schreibvorgänge mit Validierung) und DAL-Muster (komplexe Leseabfragen) zu kombinieren:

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

**Vorteile:**

- Repository für CRUD mit Validierung und Typsicherheit
- DAL für komplexe Abfragen mit voller Kysely-Flexibilität
- Gemeinsame Plugins für beide Muster (Soft-Delete, RLS usw.)
- Einzelne Transaktion für Konsistenz

## Validierungssteuerung {#validation-control}

Die Repository-Validierung wird **pro Repository** über Konfigurationsoptionen gesteuert —
Umgebungsvariablen ändern niemals das Verhalten von über eine Factory erstellten Repositories:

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

- **Eingabevalidierung** (`create`, `update` und Bulk-Varianten) läuft über
  `schemas.create` / `schemas.update`, sofern nicht `validationStrategy: 'none'` gesetzt ist.
- **Ausgabevalidierung** parst zugeordnete Zeilen erneut mit `schemas.entity`, jedoch nur, wenn
  `validateDbResults` auf `true` steht. Der Standardwert wird bei der Repository-Erstellung aus `NODE_ENV`
  abgeleitet (`'development'` → ein, alles andere → aus).

Die Umgebungsvariable `KYSERA_VALIDATION_MODE` betrifft **nur** die
eigenständigen Hilfsfunktionen `shouldValidate()` und `createValidator().validateConditional()`
— sie wird von über eine Factory erstellten Repositories niemals abgefragt:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Datenbankunterstützung {#database-support}

| Funktion       | PostgreSQL   | MySQL                               | SQLite       |
| -------------- | ------------ | ----------------------------------- | ------------ |
| RETURNING      | Nativ        | Emuliert (Insert + Refetch)         | Nativ        |
| Bulk-Insert    | Einzelne Abfrage | Zeile für Zeile in einer Transaktion | Einzelne Abfrage |
| Zusammengesetzte Schlüssel | ✓ | ✓                                   | ✓            |
| UUID           | ✓            | ✓                                   | ✓            |
| Paginierung    | LIMIT/OFFSET | LIMIT/OFFSET                        | LIMIT/OFFSET |

**Hinweise:**

- Bei gewöhnlichen MySQL-Repository-Inserts und -Updates ruft Kysera Datensätze erneut über den Primärschlüssel ab (unter Verwendung von `insertId` bei Auto-Increment-Schlüsseln). Dieses Verhalten gilt nicht für die [Upsert-Hilfsfunktionen](#upsert-helpers) oder für `atomicStatusTransition`.
- MySQL-Bulk-Inserts laufen Zeile für Zeile innerhalb einer automatischen Transaktion und werden bei einem Fehler als Ganzes zurückgerollt — siehe [Verhalten von `bulkCreate`](#batch-operations).
- `'mssql'` wird als `DialectConfig`-Wert akzeptiert, aber Repository-Operationen enthalten keine MSSQL-spezifischen Codepfade (insbesondere keine Behandlung der OUTPUT-Klausel).
- `paginate()` und `paginateCursor()` geben immer `ORDER BY` aus und verwenden standardmäßig die erste Primärschlüsselspalte als `orderBy`, wenn nichts angegeben ist. `find({ limit, offset })` fügt keine Standardsortierung hinzu — übergib `orderBy` oder `sort` für deterministische Seiten.
- Boolesche Werte werden so zurückgegeben, wie der Treiber sie liefert (z. B. `1`/`0` bei MySQL und SQLite) — Kysera führt keine Normalisierung durch; konvertiere sie in `mapRow`, falls deine Entität `boolean` verwendet.
- Alle Datenbanken unterstützen zusammengesetzte Primärschlüssel.

Weitere Details findest du unter [Factory](/de/docs/api/repository/factory), [Validierung](/de/docs/api/repository/validation) und [Typen](/de/docs/api/repository/types).
