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
description: "Repository deseni paketi API referansı"
slug: "/tr/docs/api/repository"
locale: "tr"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Doğrulamadan bağımsız (validation-agnostic) tasarıma sahip tip güvenli repository deseni uygulaması. Zod, Valibot, TypeBox veya yerel TypeScript doğrulamasını destekler.

## Kurulum {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Genel Bakış {#overview}

**Bağımlılıklar:** @kysera/executor, @kysera/dal, @kysera/core
**Eş Bağımlılıklar:** kysely >=0.29.0, zod ^4.3.6 (isteğe bağlı)

:::tip{title="Birleşik Yürütme Katmanı"}
`@kysera/repository`, eklenti yönetimi için arka planda `@kysera/executor` kullanır. Eklentiler, sorgu yakalama (`interceptQuery`) ve repository uzantıları (`extendRepository`) aracılığıyla çalışır. Sorgu yakalayıcılar hem Repository hem de DAL desenleri için geçerlidir. Repository uzantıları yalnızca Repository deseniyle çalışır.
:::

## Temel Dışa Aktarımlar {#core-exports}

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

:::note{title="Operatör hataları"}
`InvalidOperatorError` bilinmeyen operatör adları (ör. `$regex`) için fırlatılırken,
`InvalidOperatorValueError` geçerli bir operatör hatalı biçimlendirilmiş bir değer
aldığında fırlatılır (dizi olmadan `$in`, iki elemanlı bir tuple olmadan `$between`,
string olmayan bir değerle string operatörü, boolean olmayan bir değerle `$isNull`).
Her ikisi de tüm tabloyu döndürecek şekilde filtreyi sessizce düşürmek yerine
açıkça hata verir. Bkz. [Sorgu Operatörleri](/tr/docs/api/repository/operators#error-handling).
:::

| Dışa Aktarım | Amaç |
| --- | --- |
| `normalizeSchema` | Herhangi bir şema benzeri nesneyi ValidationSchema olarak normalleştirir. |
| `ValidationIssue` | Doğrulama sorunu ayrıntıları |
| `isOperatorObject` | Bir değerin operatör nesnesi olup olmadığını kontrol eder (`$` önekli anahtarlara sahip) |
| `isValidOperator` | Bir anahtarın geçerli bir operatör olup olmadığını kontrol eder |
| `isLogicalOperator` | Bir anahtarın mantıksal operatör (`$or`, `$and`) olup olmadığını kontrol eder |
| `hasOperators` | `where` yan tümcesinin operatör kullanıp kullanmadığını kontrol eder (basit eşitliğe karşı) |
| `validateOperators` | Bir `where` yan tümcesindeki tüm operatörleri doğrular |
| `extractColumns` | Bir `where` yan tümcesinden sütun adlarını çıkarır (doğrulama için) |
| `applyCondition` | Bir koşul değerini ayrıştırır ve sorgu oluşturucuya uygular |
| `applyWhereClause` | Bir `where` yan tümcesini (`$or`/`$and` desteğiyle) bir ifade oluşturucuya uygular |
| `ALL_OPERATORS` | Tüm geçerli operatörler (doğrulama için) |
| `COMPARISON_OPERATORS` | Desteklenen tüm karşılaştırma operatörleri |
| `ARRAY_OPERATORS` | Desteklenen tüm dizi operatörleri |
| `STRING_OPERATORS` | Desteklenen tüm string operatörleri |
| `NULL_OPERATORS` | Desteklenen tüm null operatörleri |
| `RANGE_OPERATORS` | Aralık operatörü |
| `LOGICAL_OPERATORS` | Mantıksal operatörler |
| `SortSpec` | Tekli sıralama belirtimi |
| `ComparisonOperators` | Sayısal ve karşılaştırılabilir değerler için karşılaştırma operatörleri |
| `ArrayOperators` | IN/NOT IN sorguları için dizi operatörleri |
| `StringOperators` | String desen operatörleri |
| `NullOperators` | Null kontrol operatörleri |
| `RangeOperator` | BETWEEN sorguları için aralık operatörü |
| `FieldOperators` | Bir alan değeri için birleştirilmiş tüm operatörler |

## createRepositoryFactory {#createrepositoryfactory}

Tekil repository'ler oluşturmak için yöntemler sağlayan tiplenmiş bir repository fabrikası oluşturun.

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

:::note{title="DialectConfig kullanımdan kaldırılmıştır"}
`DialectConfig`, `Dialect` birleşimi etrafında eski bir sarmalayıcıdır ve
geriye dönük uyumluluk için korunmaktadır. Yeni kodlarda, diyalekt tipinin
kendisine ihtiyaç duyduğunuzda `Dialect` tipini `@kysera/core` üzerinden içe aktarın.
:::

**Şema Seçeneği:**

`schema` seçeneği, çok kiracılı (multi-tenant) uygulamalar veya alan ayrımı için PostgreSQL şema desteğini etkinleştirir:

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

### Zod ile Örnek {#example-with-zod}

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

### Yerel Adaptör ile Örnek (Doğrulama Olmadan) {#example-with-native-adapter-no-validation}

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

## Repository Yöntemleri {#repository-methods}

Tüm repository yöntemleri tip güvenlidir ve yapılandırdığınız doğrulama kütüphanesiyle (Zod, Valibot, TypeBox veya yerel TypeScript) entegre çalışır.

### Tekil Kayıt İşlemleri {#single-record-operations}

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

**Doğrulama Entegrasyonu:**

`create` ve `update` yöntemleri, yapılandırdığınız şemaları kullanarak girdiyi otomatik olarak doğrular:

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

### Toplu İşlemler {#batch-operations}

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

**`bulkCreate` davranışı:**

- **PostgreSQL/SQLite:** Verimlilik için tek bir `INSERT ... RETURNING` sorgusu kullanır.
- **MySQL:** Kayıtları otomatik bir transaction içinde tek tek ekler (MySQL `RETURNING` desteğine sahip değildir). Herhangi bir ekleme başarısız olursa tüm toplu işlem geri alınır.

**`bulkUpdate` davranışı:**

- Güncellemeler **sıralı olarak** işlenir (paralel değil, her seferinde bir tane).
- Herhangi bir kayıt bulunamazsa hemen bir `NotFoundError` fırlatılır ve kalan güncellemeler atlanır.
- Atomiklik için bir transaction içine sarın: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — geri çağırma işlevi (callback), transaction'a bağlı bir repository kullanmalıdır (dış repository çağrıları transaction dışına çıkar ve kysely 0.29'dan itibaren tek bağlantılı SQLite üzerinde kilitlenmeye (deadlock) yol açar)

### Sorgu İşlemleri {#query-operations}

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

### Operatörlerle Gelişmiş find() {#enhanced-find-with-operators}

`find()` yöntemi, gelişmiş filtreleme, sıralama ve sütun seçimi için MongoDB tarzı sorgu operatörlerini destekler:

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

**Desteklenen Operatörler:**

| Operatör | Açıklama | Örnek |
|----------|----------|-------|
| `$eq` | Eşittir | `{ status: { $eq: 'active' } }` |
| `$ne` | Eşit değildir | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Büyüktür | `{ age: { $gt: 18 } }` |
| `$gte` | Büyük veya eşittir | `{ age: { $gte: 18 } }` |
| `$lt` | Küçüktür | `{ price: { $lt: 100 } }` |
| `$lte` | Küçük veya eşittir | `{ price: { $lte: 100 } }` |
| `$in` | Değer dizi içindedir | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Değer dizi içinde değildir | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | SQL LIKE deseni | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | Büyük/küçük harfe duyarsız LIKE (tüm diyalektler) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Alt dize içerir | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | İle başlar | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | İle biter | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Değer aralık içindedir | `{ price: { $between: [10, 100] } }` |
| `$isNull` | NULL değeridir | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | NULL değildir | `{ email: { $isNotNull: true } }` |
| `$or` | Mantıksal VEYA | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | Mantıksal VE | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="MongoDB NULL semantiği"}
`$ne` ve `$nin`, MongoDB semantiğini izler: sütunun `NULL` olduğu satırlar
**eşleşir**. Kysera bunları `(col <> ? OR col IS NULL)` ve
`(col NOT IN (...) OR col IS NULL)` şeklinde derler — düz SQL `<>` / `NOT IN`,
NULL satırları sessizce düşürürdü. NULL değerlerini de hariç tutmak için listeye `null`
ekleyin (`$nin: [x, null]`) veya `$isNotNull: true` ile birleştirin. Simetrik olarak,
`$in: [x, null]` NULL satırlarla eşleşir ve `$ne: null`, `IS NOT NULL` olarak derlenir.
:::

**Örnekler:**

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

**Null İşleme:**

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

**Operatörleri Birleştirme:**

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

### Sayfalama {#pagination}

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

### Transaction Desteği {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Transaction desteği için tek seferde birden fazla repository oluşturun. Bu yardımcı fonksiyon, paylaşılan bir executor ile birden fazla repository'yi yönetmek için temiz bir desen sunar.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Örnek {#example}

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

Eklenti destekli bir eklenti kapsayıcısı (repository yöneticisi) oluşturun. Adına rağmen `createORM` geleneksel bir ORM değildir; repository'leri yöneten ve `@kysera/executor` aracılığıyla birleşik eklenti yürütmesi sağlayan hafif bir eklenti kapsayıcısıdır.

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

:::note{title="Bildirilen ve çalışma zamanı tipi"}
`PluginOrm.executor` (ve repository fabrikalarına geçirilen executor), mevcut
Kysely tipli kodların tür dönüştürme (cast) olmadan kabul etmesi için düz `Kysely<DB>`
olarak bildirilmiştir. Çalışma zamanında ise `createExecutor()` tarafından oluşturulan
eklenti farkındalığına sahip executor'dır — bunu incelemek için `@kysera/executor`
paketinden `isKyseraExecutor()` / `getPlugins()` fonksiyonlarını kullanın.
:::

**Parametreler:**

- `db` - Kysely veritabanı örneği veya KyseraExecutor (executor geçirilirse eklentileri kullanılır)
- `plugins` - Uygulanacak isteğe bağlı eklenti dizisi (executor geçirilirse executor eklentileriyle birleştirilir)

**Dönüş Değeri:** `Promise<PluginOrm<DB>>` - Executor ve repository fabrikası içeren eklenti kapsayıcısı

**createORM nedir?**

`createORM`, geleneksel bir ORM değil, bir **eklenti kapsayıcısı** ve **repository yöneticisidir**. Şunları sağlar:

- Eklenti başlatma ve yaşam döngüsü yönetimi
- Repository'ler genelinde birleşik sorgu yakalama
- Eklenti uzantılarına sahip repository fabrikası
- Hem Repository hem de DAL desenleri için transaction desteği

**Nasıl çalışır:**

1. `@kysera/executor` paketinden `createExecutor(db, plugins)` kullanarak eklenti farkındalığına sahip bir executor oluşturur
2. Eklentiler doğrulanır, bağımlılıkları çözümlenir ve başlatılır
3. Sorgu yakalayıcılar (`interceptQuery`), `applyPlugins` fonksiyonu aracılığıyla otomatik olarak uygulanır
4. Repository uzantıları (`extendRepository`), `createRepository` sırasında özel yöntemler ekler
5. DAL entegrasyonu için `createContext()` ve CQRS-lite desenleri için `transaction()` sağlar

### Temel Örnek {#basic-example}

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

### CQRS-lite Deseni: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Aynı transaction içinde Repository'yi (doğrulamalı yazmalar için) ve DAL'ı (karmaşık okumalar için) bir arada kullanın:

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

### Gelişmiş: Paylaşılan Executor Deseni {#advanced-shared-executor-pattern}

Maksimum kontrol ve yeniden kullanılabilirlik için önce bir executor oluşturun ve bunu Repository ile DAL desenleri arasında paylaşın:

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

**Paylaşılan executor'ın avantajları:**

- Eklenti yapılandırması için tek doğruluk kaynağı
- Sorgu yakalayıcılar hem Repository hem de DAL içinde tutarlı çalışır
- Daha iyi performans (eklentiler bir kez başlatılır)
- Daha kolay test etme (executor'ı bir kez taklit edin)

## Doğrulama Adaptörleri {#validation-adapters}

Kysera Repository, adaptörler aracılığıyla birden fazla doğrulama kütüphanesini destekler. Bu, satıcı bağımlılığını (vendor lock-in) ortadan kaldırır ve tercih ettiğiniz doğrulama kütüphanesini seçmenize olanak tanır.

### ValidationSchema Arayüzü {#validationschema-interface}

Tüm adaptörler bu birleşik arayüzü uygular:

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

Çalışma zamanı doğrulaması yoktur — yalnızca tip dönüştürme yapar. Veri kaynaklarınıza güvendiğinizde kullanın.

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

Basit bir doğrulama fonksiyonundan kendi doğrulama adaptörünüzü oluşturun:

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

Eklentili tek bir repository oluşturmak için basitleştirilmiş yardımcı fonksiyon. Bu, `createORM` için kullanışlı bir sarmalayıcıdır.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Temel Örnek {#basic-example-1}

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

**Ne zaman kullanılır:**

- Eklentilerle basit tekli repository kurulumu
- DAL entegrasyonuna ihtiyacınız olmadığında
- Minimum basmakalıp (boilerplate) kod istediğinizde

**Şu durumlarda bunun yerine `createORM()` kullanın:**

- Paylaşılan eklentilerle birden fazla repository oluştururken
- DAL entegrasyonuna (`createContext`, `transaction`) ihtiyacınız olduğunda
- CQRS-lite deseni desteği istediğinizde
## ContextAwareRepository {#contextawarerepository}

Executor değiştirme yoluyla temiz transaction yönetimi gerektiren repository'ler için soyut temel sınıf (abstract base class).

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

### Örnek Kullanım {#example-usage}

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

**Avantajları:**

- Temiz API: Her metotta `executor` parametresi gerektirmez
- Tür güvenli: `withExecutor()` tüm metotlarıyla aynı repository türünü döndürür
- Örneği korur: Özel özellikler ve metotlar korunur

## Upsert Yardımcıları {#upsert-helpers}

`upsert` ve `upsertMany`, PostgreSQL ve SQLite üzerinde `INSERT ... ON CONFLICT (...) DO UPDATE` sorgusu çalıştırır. Çakışma hedefi (conflict target) olarak bir birincil anahtar veya benzersiz (unique) kısıtlama kullanın. İsteğe bağlı `returning: true` seçeneği, `RETURNING` ifadesini destekleyen bir veritabanı sürümü gerektirir.

MySQL'in `ON DUPLICATE KEY UPDATE` ifadesi herhangi bir benzersiz dizinle (unique index) eşleşebilir ve bu yardımcıların gerektirdiği açık çakışma hedefini ifade edemez. Bu yardımcılardan hiçbirini MySQL veya SQL Server ile kullanmayın. MySQL uygulamanız eşleşen herhangi bir benzersiz anahtarı bilinçli olarak kabul ediyorsa doğrudan Kysely'nin `onDuplicateKeyUpdate()` metodunu kullanın.

### upsert {#upsert}

Bir Kysely örneği veya transaction'ı, tablo adını, bir satırı ve seçenekler kümesini geçirin. Girdi sütunları Kysely'nin `Insertable` türünü kullanır. Sonuç ise `Selectable` kullanır; böylece otomatik oluşturulan sütunlar veritabanı okuma türlerine sahip olur.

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

| Seçenek | Davranış |
| --- | --- |
| `conflictColumns` | Gerektiğinde bileşik anahtar (composite key) için kullanılabilecek zorunlu sütun adları dizisi. |
| `updateColumns` | Güncellemeleri sınırlandırmak için boş olmayan bir liste sağlayın. Varsayılan olarak, çakışma sütunları hariç sağlanan tüm sütunlar güncellenir. |
| `returning` | Varsayılan değeri `false` olup `undefined` olarak çözümlenir. Eklenen veya güncellenen satırı istemek için `true` geçirin. |

### upsertMany {#upsertmany}

Aynı yapıya (shape) sahip satırlardan oluşan bir dizi geçirin. Varsayılan olarak, çakışma hedefi hariç hangi sütunların güncelleneceğini ilk satır belirler. Her güncelleme, değerlerini karşılık gelen `excluded` satırından okur. Paylaşılan bir listeyi açıkça belirtmek için `updateColumns` kullanın.

| Seçenekler | Dönüş türü | Boş girdi |
| --- | --- | --- |
| `returning` belirtilmemiş veya `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Upsert Örnekleri {#upsert-examples}

Bu örnek `users.email` üzerinde benzersiz (unique) bir kısıtlama olduğunu varsayar.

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

`where` içinde benzersiz bir anahtar kullanın ve gereken mevcut durum ile hedef durumu sağlayın. Koşullu `UPDATE` yalnızca beklenen durumdaki satırlara uygulanır. Geniş kapsamlı bir `where` koşulu, yardımcı yalnızca tek bir satır döndürse bile birden fazla satırı değiştirebilir.

Varsayılan olarak yardımcı `UPDATE ... RETURNING` kullanır. `null` sonucu hiçbir satırın döndürülmediği anlamına gelir; anahtar eksik olabilir veya durumu zaten değişmiş olabilir. Kysera 0.10.7'de `returning: false` önce etkilenen satır sayısını kontrol eder. Güncelleme hiçbir satırı değiştirmediyse yardımcı okuma yapmadan `null` döndürür. Aksi takdirde satırı aynı anahtar ve hedef durumla okur. Hedef durum, çakışan bir `additionalUpdates` alanına göre önceliklidir. Bu ifadeler arasında başka bir değişiklik gerçekleşebilir; döndürülen durum ile sonraki işlemlerin tutarlı olması gerektiğinde bir transaction kullanın.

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

Aşağıdaki tablo `id` üzerinde bir birincil anahtar kullanır. Zaten `processing` durumunda olan bir satıra karşı aynı sahiplenme (claim) işlemini yeniden denemek koşullu güncellemeyi kazanamaz.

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

Bu işlem veritabanı durum geçişini korur. Ödeme gönderme gibi harici bir işlem için ayrıca bir idempotency anahtarı veya transactional outbox kullanın.

## TableOperations {#tableoperations}

Veritabanı işlemleri için düşük seviyeli arayüz. `createBaseRepository` tarafından dahili olarak kullanılır ancak özel repository uygulamaları için doğrudan da kullanılabilir.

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

**Şema Desteği:**

`options.schema` sağlandığında tüm sorgular, Kysely'nin `.withSchema()` metodu kullanılarak otomatik olarak söz konusu PostgreSQL şemasına kapsamlanır:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Örnek: Özel Repository {#example-custom-repository}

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

### Örnek: Şema ile Çok Kiracılı Yapı {#example-multi-tenant-with-schema}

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

## BaseRepository Interface {#baserepository-interface}

Tüm repository'lerin uyguladığı çekirdek repository arayüzü:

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

## Eklenti Entegrasyonu {#plugin-integration}

### Eklenti Türleri {#plugin-types}

Eklentiler iki tür işlevsellik sağlayabilir:

1. **Sorgu Kesiciler (Query Interceptors)** (`interceptQuery`) - Sorguları çalıştırılmadan önce değiştirir
   - Örnekler: yumuşak silme (soft-delete) filtrelemesi, RLS politikaları
   - Hem Repository hem de DAL desenleriyle çalışır
   - Eklenti farkında (plugin-aware) executor tarafından otomatik olarak uygulanır

2. **Repository Uzantıları (Repository Extensions)** (`extendRepository`) - Repository'lere metotlar ekler
   - Örnekler: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Yalnızca Repository deseniyle çalışır
   - Repository oluşturma sırasında `createORM` tarafından uygulanır

### Eklenti Çalışma Akışı {#plugin-execution-flow}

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

### Executor ile Çalışma {#working-with-executor}

Repository yöneticisinden alttaki executor'a erişebilirsiniz:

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

### Transaction İçinde Eklenti Yayılımı {#transaction-plugin-propagation}

Eklentiler transaction'lar boyunca otomatik olarak yayılır:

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

## Birincil Anahtar Türleri {#primary-key-types}

Kysera Repository çeşitli birincil anahtar yapılandırmalarını destekler:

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

### Bileşik Anahtarlarla Çalışma {#working-with-composite-keys}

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

Bir satırdan veya varlıktan (entity) birincil anahtar değerini çıkarın — tek sütunlu
anahtarlar için skaler bir değer, bileşik anahtarlar için bir nesne:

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

## Dinamik Sütun Güvenliği {#dynamic-column-safety}

Dinamik sütun adları kabul eden repository metotları (`find` koşulları,
`orderBy` dizeleri, `selectWhere`, …) bunları SQL'e ulaşmadan önce doğrular.
Koruma arayüzü, özel sorgu kodlarında kullanılmak üzere dışa aktarılır:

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

`ColumnValidationOptions` türü `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` şeklindedir
— doğrulama varsayılan olarak açıktır ve üretim ortamında açık tutulabilecek kadar hafif maliyetlidir.
Düz tanımlayıcı (identifier) olmayan dinamik `orderBy` değerleri (ör. `'name desc'`)
veritabanına gönderilmek yerine hata fırlatır; bu aynı zamanda SQLite'ta bu tür bir değerin
dize sabiti (string literal) olarak ele alınması hata durumunu da yakalar.

## CQRS-lite Deseni {#cqrs-lite-pattern}

Repository (doğrulamalı yazmalar) ve DAL (karmaşık okumalar) desenlerini bir arada kullanmak için `orm.createContext()` ve `orm.transaction()` metotlarını kullanın:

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

**Avantajları:**

- Doğrulama ve tür güvenliği içeren CRUD işlemleri için Repository
- Tam Kysely esnekliğiyle karmaşık sorgular için DAL
- Her iki desen arasında paylaşılan eklentiler (soft-delete, RLS vb.)
- Tutarlılık için tek transaction

## Doğrulama Kontrolü {#validation-control}

Repository doğrulaması yapılandırma seçenekleri aracılığıyla **repository bazında** kontrol edilir —
ortam değişkenleri factory ile oluşturulan repository'lerin davranışını asla değiştirmez:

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

- **Girdi doğrulaması** (`create`, `update` ve toplu işlem varyantları), `validationStrategy: 'none'` ayarlanmadığı sürece `schemas.create` / `schemas.update` üzerinden çalışır.
- **Çıktı doğrulaması**, eşlenmiş (mapped) satırları yalnızca `validateDbResults` değeri `true` olduğunda `schemas.entity` ile yeniden ayrıştırır. Varsayılan değeri repository oluşturulurken `NODE_ENV` değişkeninden türetilir (`'development'` → açık, diğer her şey → kapalı).

`KYSERA_VALIDATION_MODE` ortam değişkeni **yalnızca** bağımsız `shouldValidate()` ve `createValidator().validateConditional()` yardımcılarını etkiler — factory ile oluşturulan repository'ler tarafından asla dikkate alınmaz:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Veritabanı Desteği {#database-support}

| Özellik        | PostgreSQL   | MySQL                       | SQLite       |
| -------------- | ------------ | --------------------------- | ------------ |
| RETURNING      | Yerel        | Öykünülmüş (insert + yeniden getirme) | Yerel        |
| Toplu Ekleme   | Tek sorgu    | Transaction içinde satır satır | Tek sorgu    |
| Bileşik Anahtarlar | ✓        | ✓                           | ✓            |
| UUID           | ✓            | ✓                           | ✓            |
| Sayfalama      | LIMIT/OFFSET | LIMIT/OFFSET                | LIMIT/OFFSET |

**Notlar:**

- Sıradan MySQL repository eklemeleri ve güncellemeleri için Kysera, kayıtları birincil anahtara göre yeniden getirir (otomatik artan anahtarlar için `insertId` kullanarak). Bu davranış [upsert yardımcıları](#upsert-helpers) veya `atomicStatusTransition` için geçerli değildir.
- MySQL toplu eklemeleri otomatik bir transaction içinde satır satır çalışır ve hata durumunda bir bütün olarak geri alınır (rollback) — bkz. [`bulkCreate` davranışı](#batch-operations).
- `'mssql'`, bir `DialectConfig` değeri olarak kabul edilir, ancak repository işlemleri MSSQL'e özgü kod yolları içermez (özellikle `OUTPUT` yan tümcesi işleme yoktur).
- `paginate()` ve `paginateCursor()` her zaman `ORDER BY` üretir ve belirtilmediğinde varsayılan olarak `orderBy` için ilk birincil anahtar sütununu kullanır. `find({ limit, offset })` varsayılan bir sıralama eklemez — deterministik sayfalar için `orderBy` veya `sort` geçirin.
- Boolean değerler sürücünün sağladığı biçimde döndürülür (ör. MySQL ve SQLite üzerinde `1`/`0`) — Kysera herhangi bir normalleştirme yapmaz; varlığınız `boolean` kullanıyorsa dönüştürme işlemini `mapRow` içinde yapın.
- Tüm veritabanları bileşik birincil anahtarları destekler.

Daha fazla ayrıntı için [Factory](/tr/docs/api/repository/factory), [Doğrulama](/tr/docs/api/repository/validation) ve [Türler](/tr/docs/api/repository/types) sayfalarına bakın.
