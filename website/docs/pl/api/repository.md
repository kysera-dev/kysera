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
description: "Dokumentacja API pakietu wzorca repozytorium"
slug: "/pl/docs/api/repository"
locale: "pl"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Bezpieczna typowo implementacja wzorca repozytorium o architekturze niezależnej od biblioteki walidacji. Obsługuje Zod, Valibot, TypeBox oraz natywną walidację TypeScript.

## Instalacja {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Przegląd {#overview}

**Zależności:** @kysera/executor, @kysera/dal, @kysera/core
**Zależności równorzędne (peer dependencies):** kysely >=0.29.0, zod ^4.3.6 (opcjonalnie)

:::tip{title="Ujednolicona warstwa wykonywania"}
`@kysera/repository` wykorzystuje pod spodem `@kysera/executor` do zarządzania wtyczkami. Wtyczki działają poprzez przechwytywanie zapytań (`interceptQuery`) oraz rozszerzenia repozytoriów (`extendRepository`). Interceptory zapytań działają zarówno dla wzorca Repository, jak i DAL. Rozszerzenia repozytoriów działają wyłącznie ze wzorcem Repository.
:::

## Główne eksporty {#core-exports}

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

:::note{title="Błędy operatorów"}
Wyjątek `InvalidOperatorError` jest rzucany dla nieznanych nazw operatorów (np. `$regex`),
natomiast `InvalidOperatorValueError` jest rzucany, gdy prawidłowy operator otrzyma
niepoprawną wartość (`$in` bez tablicy, `$between` bez dwuelementowej
krotki, operator tekstowy z wartością inną niż ciąg znaków, `$isNull` z wartością niebędącą typem logicznym).
Oba przerywają działanie z jawnym błędem zamiast po cichu pomijać filtr, co skutkowałoby
zwróceniem całej tabeli. Zobacz [Operatory zapytań](/pl/docs/api/repository/operators#error-handling).
:::

| Eksport | Przeznaczenie |
| --- | --- |
| `normalizeSchema` | Normalizuje dowolny obiekt przypominający schemat do postaci ValidationSchema. |
| `ValidationIssue` | Szczegóły problemu walidacji |
| `isOperatorObject` | Sprawdza, czy wartość jest obiektem operatora (zawiera klucze z prefiksem $) |
| `isValidOperator` | Sprawdza, czy klucz jest prawidłowym operatorem |
| `isLogicalOperator` | Sprawdza, czy klucz jest operatorem logicznym (`$or`, `$and`) |
| `hasOperators` | Sprawdza, czy klauzula where używa jakichkolwiek operatorów (w przeciwieństwie do prostego porównania równości) |
| `validateOperators` | Waliduje wszystkie operatory w klauzuli where |
| `extractColumns` | Wyodrębnia nazwy kolumn z klauzuli where (na potrzeby walidacji) |
| `applyCondition` | Parsuje wartość warunku i stosuje ją w kreatorze zapytań |
| `applyWhereClause` | Stosuje klauzulę where (z obsługą `$or`/`$and`) w kreatorze wyrażeń |
| `ALL_OPERATORS` | Wszystkie prawidłowe operatory (na potrzeby walidacji) |
| `COMPARISON_OPERATORS` | Wszystkie obsługiwane operatory porównania |
| `ARRAY_OPERATORS` | Wszystkie obsługiwane operatory tablicowe |
| `STRING_OPERATORS` | Wszystkie obsługiwane operatory tekstowe |
| `NULL_OPERATORS` | Wszystkie obsługiwane operatory wartości null |
| `RANGE_OPERATORS` | Operator zakresu |
| `LOGICAL_OPERATORS` | Operatory logiczne |
| `SortSpec` | Specyfikacja pojedynczego sortowania |
| `ComparisonOperators` | Operatory porównania dla wartości liczbowych i porównywalnych |
| `ArrayOperators` | Operatory tablicowe dla zapytań IN/NOT IN |
| `StringOperators` | Operatory dopasowywania wzorców tekstowych |
| `NullOperators` | Operatory sprawdzania wartości null |
| `RangeOperator` | Operator zakresu dla zapytań BETWEEN |
| `FieldOperators` | Wszystkie operatory połączone dla wartości pola |

## createRepositoryFactory {#createrepositoryfactory}

Tworzy typowaną fabrykę repozytoriów udostępniającą metody do tworzenia poszczególnych repozytoriów.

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

:::note{title="DialectConfig jest przestarzały"}
`DialectConfig` jest starszym wrapperem wokół unii `Dialect`, zachowanym dla
wstecznej kompatybilności. W nowym kodzie importuj `Dialect` z `@kysera/core`,
gdy potrzebujesz samego typu dialektu.
:::

**Opcja schema:**

Opcja `schema` włącza obsługę schematów PostgreSQL w aplikacjach multi-tenant lub do separacji domen:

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

### Przykład z Zod {#example-with-zod}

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

### Przykład z natywnym adapterem (bez walidacji) {#example-with-native-adapter-no-validation}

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

## Metody repozytorium {#repository-methods}

Wszystkie metody repozytorium są bezpieczne typowo i integrują się ze skonfigurowaną biblioteką walidacji (Zod, Valibot, TypeBox lub natywnym TypeScript).

### Operacje na pojedynczym rekordzie {#single-record-operations}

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

**Integracja z walidacją:**

Metody `create` i `update` automatycznie walidują dane wejściowe przy użyciu skonfigurowanych schematów:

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

### Operacje wsadowe {#batch-operations}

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

**Zachowanie `bulkCreate`:**

- **PostgreSQL/SQLite:** Dla wydajności używa pojedynczego zapytania `INSERT ... RETURNING`.
- **MySQL:** Wstawia rekordy jeden po drugim wewnątrz automatycznej transakcji (MySQL nie obsługuje klauzuli `RETURNING`). Jeśli którekolwiek wstawienie się nie powiedzie, cała partia zostaje wycofana.

**Zachowanie `bulkUpdate`:**

- Aktualizacje są przetwarzane **sekwencyjnie** (pojedynczo, jedna po drugiej, a nie równolegle).
- Jeśli którykolwiek rekord nie zostanie znaleziony, natychmiast rzucany jest błąd `NotFoundError`, a pozostałe aktualizacje są pomijane.
- Aby zapewnić atomowość, opakuj operację w transakcję: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — funkcja zwrotna musi używać repozytorium powiązanego z transakcją (wywołania na zewnętrznym repozytorium uciekają poza transakcję, a od wersji kysely 0.29 powodują zakleszczenie w SQLite z pojedynczym połączeniem)

### Operacje zapytań {#query-operations}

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

### Rozszerzone find() z operatorami {#enhanced-find-with-operators}

Metoda `find()` obsługuje operatory zapytań w stylu MongoDB do zaawansowanego filtrowania, sortowania i wyboru kolumn:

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

**Obsługiwane operatory:**

| Operator | Opis | Przykład |
|----------|-------------|---------|
| `$eq` | Równe | `{ status: { $eq: 'active' } }` |
| `$ne` | Różne od | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Większe niż | `{ age: { $gt: 18 } }` |
| `$gte` | Większe lub równe | `{ age: { $gte: 18 } }` |
| `$lt` | Mniejsze niż | `{ price: { $lt: 100 } }` |
| `$lte` | Mniejsze lub równe | `{ price: { $lte: 100 } }` |
| `$in` | Wartość w tablicy | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Wartość spoza tablicy | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Wzorzec SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE bez rozróżniania wielkości liter (wszystkie dialekty) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Zawiera podciąg znaków | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Zaczyna się od | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Kończy się na | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Wartość z zakresu | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Jest NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Nie jest NULL | `{ email: { $isNotNull: true } }` |
| `$or` | Logiczne LUB (OR) | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | Logiczne ORAZ (AND) | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Semantyka wartości NULL jak w MongoDB"}
Operatory `$ne` i `$nin` działają zgodnie z semantyką MongoDB: wiersze, w których kolumna ma wartość `NULL`,
**pasują do warunku**. Kysera kompiluje je do `(col <> ? OR col IS NULL)` oraz
`(col NOT IN (...) OR col IS NULL)` — czyste SQL-owe `<>` / `NOT IN` po cichu
odrzuciłoby wiersze z wartościami NULL. Aby wykluczyć również wartości NULL, dodaj `null` do listy
(`$nin: [x, null]`) lub połącz warunek z `$isNotNull: true`. Symetrycznie,
`$in: [x, null]` dopasowuje wiersze NULL, a `$ne: null` kompiluje się do `IS NOT NULL`.
:::

**Przykłady:**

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

**Obsługa wartości Null:**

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

**Łączenie operatorów:**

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

### Paginacja {#pagination}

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

### Obsługa transakcji {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Tworzy wiele repozytoriów jednocześnie na potrzeby obsługi transakcji. Ten helper zapewnia przejrzysty wzorzec zarządzania wieloma repozytoriami ze współdzielonym obiektem executor.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Przykład {#example}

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

Tworzy kontener wtyczek (menedżer repozytoriów) z obsługą wtyczek. Wbrew nazwie `createORM` nie jest tradycyjnym ORM-em — to lekki kontener wtyczek, który zarządza repozytoriami i zapewnia ujednolicone wykonywanie wtyczek za pośrednictwem `@kysera/executor`.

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

:::note{title="Typ deklarowany a typ w czasie wykonania"}
`PluginOrm.executor` (oraz executor przekazywany do fabryk repozytoriów) jest
zadeklarowany jako zwykłe `Kysely<DB>`, dzięki czemu istniejący kod typowany pod Kysely akceptuje go bez
rzutowań. W czasie wykonania jest to executor obsługujący wtyczki utworzony przez
`createExecutor()` — użyj `isKyseraExecutor()` / `getPlugins()` z
`@kysera/executor`, aby go zbadać.
:::

**Parametry:**

- `db` - Instancja bazy danych Kysely lub KyseraExecutor (jeśli przekazano executor, używane są jego wtyczki)
- `plugins` - Opcjonalna tablica wtyczek do zastosowania (łączona z wtyczkami executora, jeśli przekazano executor)

**Zwraca:** `Promise<PluginOrm<DB>>` - Kontener wtyczek z executorem i fabryką repozytoriów

**Czym jest createORM?**

`createORM` jest **kontenerem wtyczek** i **menedżerem repozytoriów**, a nie tradycyjnym ORM-em. Zapewnia:

- Inicjalizację wtyczek i zarządzanie ich cyklem życia
- Ujednolicone przechwytywanie zapytań we wszystkich repozytoriach
- Fabrykę repozytoriów z rozszerzeniami wtyczek
- Obsługę transakcji zarówno dla wzorca Repository, jak i DAL

**Jak to działa:**

1. Tworzy executor świadomy wtyczek przy użyciu `createExecutor(db, plugins)` z `@kysera/executor`
2. Wtyczki są walidowane, ich zależności rozwiązywane, a następnie są inicjalizowane
3. Interceptory zapytań (`interceptQuery`) są stosowane automatycznie poprzez funkcję `applyPlugins`
4. Rozszerzenia repozytoriów (`extendRepository`) dodają własne metody podczas wywołania `createRepository`
5. Udostępnia `createContext()` do integracji z DAL oraz `transaction()` dla wzorców CQRS-lite

### Podstawowy przykład {#basic-example}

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

### Wzorzec CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Łącz Repository (do zapisów z walidacją) oraz DAL (do złożonych odczytów) w ramach tej samej transakcji:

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

### Zaawansowane: wzorzec współdzielonego executora {#advanced-shared-executor-pattern}

Aby uzyskać maksymalną kontrolę i możliwość ponownego użycia, najpierw utwórz executor i współdziel go między wzorcami Repository i DAL:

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

**Korzyści ze współdzielonego executora:**

- Jedno źródło prawdy dla konfiguracji wtyczek
- Interceptory zapytań działają spójnie zarówno w Repository, jak i w DAL
- Lepsza wydajność (wtyczki są inicjalizowane jednokrotnie)
- Łatwiejsze testowanie (jednorazowe mockowanie executora)

## Adaptery walidacji {#validation-adapters}

Kysera Repository obsługuje wiele bibliotek walidacji za pośrednictwem adapterów. Eliminuje to uzależnienie od jednego dostawcy i pozwala wybrać preferowaną bibliotekę walidacji.

### Interfejs ValidationSchema {#validationschema-interface}

Wszystkie adaptery implementują ten ujednolicony interfejs:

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

Brak walidacji w czasie wykonania — samo rzutowanie typów. Używaj, gdy ufasz swoim źródłom danych.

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

Utwórz własny adapter walidacji na podstawie prostej funkcji walidującej:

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

Uproszczona funkcja pomocnicza do tworzenia pojedynczego repozytorium z wtyczkami. Jest to wygodny wrapper wokół `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Podstawowy przykład {#basic-example-1}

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

**Kiedy używać:**

- Prosta konfiguracja pojedynczego repozytorium z wtyczkami
- Nie potrzebujesz integracji z DAL
- Zależy Ci na minimalnej ilości kodu szablonowego

**Użyj `createORM()` zamiast tego, gdy:**

- Tworzysz wiele repozytoriów ze współdzielonymi wtyczkami
- Potrzebujesz integracji z DAL (`createContext`, `transaction`)
- Chcesz obsługiwać wzorzec CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Abstrakcyjna klasa bazowa dla repozytoriów wymagających czystej obsługi transakcji poprzez przełączanie obiektu executor.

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

### Przykładowe użycie {#example-usage}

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

**Zalety:**

- Czyste API: brak parametru `executor` w każdej metodzie
- Bezpieczeństwo typów: `withExecutor()` zwraca ten sam typ repozytorium ze wszystkimi metodami
- Zachowanie instancji: niestandardowe właściwości i metody zostają zachowane

## Funkcje pomocnicze upsert {#upsert-helpers}

`upsert` i `upsertMany` wykonują zapytanie `INSERT ... ON CONFLICT (...) DO UPDATE` w bazach PostgreSQL oraz SQLite. Jako celu konfliktu użyj klucza głównego lub ograniczenia unikalności (unique constraint). Opcjonalne `returning: true` wymaga wersji bazy danych obsługującej klauzulę `RETURNING`.

Klauzula `ON DUPLICATE KEY UPDATE` w bazie MySQL może dopasować dowolny indeks unikalny. Nie potrafi ona wyrazić jawnego celu konfliktu wymaganego przez te funkcje pomocnicze. Nie używaj żadnej z tych funkcji z bazami MySQL ani SQL Server. Jeśli Twoja aplikacja korzystająca z MySQL celowo akceptuje dopasowanie do dowolnego pasującego klucza unikalnego, użyj bezpośrednio metody `onDuplicateKeyUpdate()` z Kysely.

### upsert {#upsert}

Przekaż instancję Kysely lub transakcję, nazwę tabeli, wiersz oraz zestaw opcji. Kolumny wejściowe korzystają z typu `Insertable` z Kysely. Wynik używa typu `Selectable`, dzięki czemu generowane kolumny mają typy odczytu bazy danych.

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

| Opcja | Zachowanie |
| --- | --- |
| `conflictColumns` | Wymagana tablica nazw kolumn, w razie potrzeby tworzących klucz złożony. |
| `updateColumns` | Podaj niepustą listę, aby ograniczyć aktualizowane kolumny. Domyślnie aktualizowane są wszystkie przekazane kolumny z wyjątkiem kolumn konfliktu. |
| `returning` | Domyślnie `false`, co zwraca `undefined`. Przekaż `true`, aby zwrócić wstawiony lub zaktualizowany wiersz. |

### upsertMany {#upsertmany}

Przekaż tablicę wierszy o tym samym kształcie. Domyślnie pierwszy wiersz określa, które kolumny są aktualizowane, z wyłączeniem celu konfliktu. Każda aktualizacja odczytuje swoje wartości z odpowiedniego wiersza `excluded`. Użyj `updateColumns`, aby jawnie określić wspólną listę.

| Opcje | Typ zwracany | Puste dane wejściowe |
| --- | --- | --- |
| `returning` pominięte lub `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Przykłady użycia upsert {#upsert-examples}

Ten przykład zakłada istnienie ograniczenia unikalności na kolumnie `users.email`.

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

Użyj unikalnego klucza w `where` oraz podaj wymagany bieżący status i status docelowy. Warunkowe `UPDATE` ma zastosowanie wyłącznie do wierszy znajdujących się w oczekiwanym stanie. Zbyt ogólne `where` może zmienić wiele wierszy, mimo że funkcja pomocnicza zwraca tylko jeden.

Domyślnie funkcja pomocnicza używa `UPDATE ... RETURNING`. Wynik `null` oznacza, że nie zwrócono żadnego wiersza — klucz może nie istnieć lub jego status mógł już ulec zmianie. W Kysera 0.10.7 opcja `returning: false` najpierw sprawdza liczbę zmodyfikowanych wierszy. Jeśli aktualizacja nie zmieniła żadnego wiersza, funkcja zwraca `null` bez wykonywania odczytu. W przeciwnym razie odczytuje wiersz według tego samego klucza i statusu docelowego. Status docelowy ma pierwszeństwo przed kolidującym polem w `additionalUpdates`. Między tymi instrukcjami może nastąpić kolejna zmiana — użyj transakcji, gdy zwracany stan i kolejne operacje muszą być spójne.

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

Poniższa tabela używa klucza głównego na kolumnie `id`. Ponowna próba przejęcia wiersza, który ma już status `processing`, nie wygra warunkowej aktualizacji.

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

Chroni to przejście stanu w bazie danych. W przypadku operacji zewnętrznych, takich jak wysyłka płatności, użyj dodatkowo klucza idempotencji lub wzorca transactional outbox.

## TableOperations {#tableoperations}

Niskopoziomowy interfejs do operacji bazodanowych. Używany wewnętrznie przez `createBaseRepository`, ale może być również stosowany bezpośrednio we własnych implementacjach repozytoriów.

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

**Obsługa schematów:**

Gdy podano `options.schema`, wszystkie zapytania są automatycznie ograniczane do tego schematu PostgreSQL za pomocą metody `.withSchema()` z Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Przykład: niestandardowe repozytorium {#example-custom-repository}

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

### Przykład: architektura multi-tenant ze schematem {#example-multi-tenant-with-schema}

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

## Interfejs BaseRepository {#baserepository-interface}

Podstawowy interfejs repozytorium implementowany przez wszystkie repozytoria:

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

## Integracja z wtyczkami {#plugin-integration}

### Typy wtyczek {#plugin-types}

Wtyczki mogą dostarczać dwa rodzaje funkcjonalności:

1. **Przechwytywacze zapytań (Query Interceptors)** (`interceptQuery`) – modyfikują zapytania przed wykonaniem
   - Przykłady: filtrowanie soft-delete, polityki RLS
   - Działają zarówno ze wzorcem Repository, jak i DAL
   - Stosowane automatycznie przez executor świadomy wtyczek

2. **Rozszerzenia repozytorium (Repository Extensions)** (`extendRepository`) – dodają metody do repozytoriów
   - Przykłady: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Działają wyłącznie ze wzorcem Repository
   - Stosowane przez `createORM` podczas tworzenia repozytorium

### Przepływ wykonywania wtyczek {#plugin-execution-flow}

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

### Praca z obiektem Executor {#working-with-executor}

Dostęp do bazowego obiektu executor można uzyskać z menedżera repozytoriów:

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

### Propagacja wtyczek w transakcjach {#transaction-plugin-propagation}

Wtyczki automatycznie propagują się przez transakcje:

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

## Typy kluczy głównych {#primary-key-types}

Kysera Repository obsługuje różne konfiguracje klucza głównego:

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

### Praca z kluczami złożonymi {#working-with-composite-keys}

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

Wyodrębnia wartość klucza głównego z wiersza lub encji — wartość skalarną dla kluczy jednokolumnowych oraz obiekt dla kluczy złożonych:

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

## Bezpieczeństwo dynamicznych nazw kolumn {#dynamic-column-safety}

Metody repozytorium przyjmujące dynamiczne nazwy kolumn (warunki `find`, ciągi znaków `orderBy`, `selectWhere`, …) walidują je przed przekazaniem do SQL. Interfejs tej ochrony jest eksportowany do użycia we własnym kodzie zapytań:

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

Typ `ColumnValidationOptions` ma postać `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` — walidacja jest domyślnie włączona i wystarczająco lekka, aby pozostawić ją włączoną w środowisku produkcyjnym. Dynamiczne wartości `orderBy`, które nie są zwykłymi identyfikatorami (np. `'name desc'`), rzucają wyjątek zamiast trafiać do bazy danych, co zapobiega również błędowi w SQLite polegającemu na traktowaniu takiej wartości jako literału tekstowego.

## Wzorzec CQRS-lite {#cqrs-lite-pattern}

Użyj `orm.createContext()` oraz `orm.transaction()`, aby łączyć wzorce Repository (zapisy z walidacją) i DAL (złożone odczyty):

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

**Zalety:**

- Repozytorium do operacji CRUD z walidacją i bezpieczeństwem typów
- DAL do złożonych zapytań z pełną elastycznością Kysely
- Wspólne wtyczki dla obu wzorców (soft-delete, RLS itp.)
- Pojedyncza transakcja zapewniająca spójność

## Kontrola walidacji {#validation-control}

Walidacja w repozytorium jest kontrolowana **na poziomie konkretnego repozytorium** poprzez opcje konfiguracji — zmienne środowiskowe nigdy nie zmieniają zachowania repozytoriów tworzonych przez fabrykę:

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

- **Walidacja danych wejściowych** (`create`, `update` oraz warianty masowe) odbywa się przez `schemas.create` / `schemas.update`, chyba że ustawiono `validationStrategy: 'none'`.
- **Walidacja danych wyjściowych** ponownie parsuje zmapowane wiersze za pomocą `schemas.entity` tylko wtedy, gdy `validateDbResults` ma wartość `true`. Wartość domyślna jest wyznaczana na podstawie `NODE_ENV` w momencie tworzenia repozytorium (`'development'` → włączona, każda inna wartość → wyłączona).

Zmienna środowiskowa `KYSERA_VALIDATION_MODE` wpływa **wyłącznie** na samodzielne funkcje pomocnicze `shouldValidate()` oraz `createValidator().validateConditional()` — nigdy nie jest brana pod uwagę przez repozytoria tworzone przez fabrykę:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Obsługa baz danych {#database-support}

| Funkcja | PostgreSQL | MySQL | SQLite |
| --- | --- | --- | --- |
| RETURNING | Natywna | Emulowana (wstawienie + ponowne pobranie) | Natywna |
| Wstawianie masowe (Bulk Insert) | Pojedyncze zapytanie | Wiersz po wierszu w transakcji | Pojedyncze zapytanie |
| Klucze złożone | ✓ | ✓ | ✓ |
| UUID | ✓ | ✓ | ✓ |
| Paginacja | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET |

**Uwagi:**

- W przypadku zwykłych operacji wstawiania i aktualizacji w repozytoriach MySQL Kysera ponownie pobiera rekordy po kluczu głównym (używając `insertId` dla kluczy auto-increment). To zachowanie nie dotyczy [funkcji pomocniczych upsert](#upsert-helpers) ani `atomicStatusTransition`.
- Wstawianie masowe (bulk insert) w MySQL działa wiersz po wierszu wewnątrz automatycznej transakcji i w razie błędu jest wycofywane w całości — zobacz [zachowanie `bulkCreate`](#batch-operations).
- Wartość `'mssql'` jest akceptowana jako wartość `DialectConfig`, jednak operacje repozytoriów nie zawierają ścieżek kodu specyficznych dla MSSQL (w szczególności brak obsługi klauzuli OUTPUT).
- Metody `paginate()` oraz `paginateCursor()` zawsze generują klauzulę `ORDER BY`, przyjmując domyślnie jako `orderBy` pierwszą kolumnę klucza głównego, jeśli nie zostanie podana. `find({ limit, offset })` nie dodaje domyślnego sortowania — przekaż `orderBy` lub `sort`, aby uzyskać deterministyczne strony.
- Wartości logiczne (boolean) są zwracane dokładnie tak, jak dostarcza je sterownik (np. `1`/`0` w MySQL i SQLite) — Kysera nie wykonuje żadnej normalizacji; dokonaj konwersji w `mapRow`, jeśli Twoja encja używa typu `boolean`.
- Wszystkie bazy danych obsługują złożone klucze główne.

Więcej szczegółów znajdziesz w sekcjach [Fabryka](/pl/docs/api/repository/factory), [Walidacja](/pl/docs/api/repository/validation) oraz [Typy](/pl/docs/api/repository/types).
