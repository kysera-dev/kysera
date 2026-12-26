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
description: "Referensi API paket pola repositori"
slug: "/id/docs/api/repository"
locale: "id"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Implementasi pola repositori yang type-safe dengan desain yang agnostik terhadap validasi. Mendukung Zod, Valibot, TypeBox, atau validasi TypeScript bawaan.

## Instalasi {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Ringkasan {#overview}

**Dependensi:** @kysera/executor, @kysera/dal, @kysera/core
**Peer Dependencies:** kysely >=0.29.0, zod ^4.3.6 (opsional)

:::tip{title="Lapisan Eksekusi Terpadu"}
`@kysera/repository` menggunakan `@kysera/executor` di balik layar untuk manajemen plugin. Plugin bekerja melalui intersepsi kueri (`interceptQuery`) dan ekstensi repositori (`extendRepository`). Interceptor kueri berlaku untuk pola Repository maupun DAL. Ekstensi repositori hanya bekerja dengan pola Repository.
:::

## Ekspor Inti {#core-exports}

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

:::note{title="Error operator"}
`InvalidOperatorError` dilemparkan untuk nama operator yang tidak dikenal (misalnya `$regex`),
sedangkan `InvalidOperatorValueError` dilemparkan ketika operator yang valid menerima
nilai yang tidak sesuai format (`$in` tanpa array, `$between` tanpa tuple dua
elemen, operator string dengan nilai non-string, `$isNull` dengan nilai non-boolean).
Keduanya gagal secara eksplisit alih-alih mengabaikan filter secara diam-diam, yang akan mengembalikan
seluruh tabel. Lihat [Operator Kueri](/id/docs/api/repository/operators#error-handling).
:::

| Ekspor | Tujuan |
| --- | --- |
| `normalizeSchema` | Menormalisasi objek mirip skema apa pun menjadi ValidationSchema. |
| `ValidationIssue` | Detail masalah validasi |
| `isOperatorObject` | Memeriksa apakah sebuah nilai merupakan objek operator (memiliki key berawalan $) |
| `isValidOperator` | Memeriksa apakah sebuah key adalah operator yang valid |
| `isLogicalOperator` | Memeriksa apakah sebuah key adalah operator logika (`$or`, `$and`) |
| `hasOperators` | Memeriksa apakah klausa where menggunakan operator apa pun (dibandingkan kesetaraan sederhana) |
| `validateOperators` | Memvalidasi semua operator dalam klausa where |
| `extractColumns` | Mengekstrak nama kolom dari klausa where (untuk validasi) |
| `applyCondition` | Mengurai nilai kondisi dan menerapkannya ke query builder |
| `applyWhereClause` | Menerapkan klausa where (dengan dukungan `$or`/`$and`) ke expression builder |
| `ALL_OPERATORS` | Semua operator yang valid (untuk validasi) |
| `COMPARISON_OPERATORS` | Semua operator perbandingan yang didukung |
| `ARRAY_OPERATORS` | Semua operator array yang didukung |
| `STRING_OPERATORS` | Semua operator string yang didukung |
| `NULL_OPERATORS` | Semua operator null yang didukung |
| `RANGE_OPERATORS` | Operator rentang |
| `LOGICAL_OPERATORS` | Operator logika |
| `SortSpec` | Spesifikasi pengurutan tunggal |
| `ComparisonOperators` | Operator perbandingan untuk nilai numerik dan nilai yang dapat dibandingkan |
| `ArrayOperators` | Operator array untuk kueri IN/NOT IN |
| `StringOperators` | Operator pola string |
| `NullOperators` | Operator pemeriksaan null |
| `RangeOperator` | Operator rentang untuk kueri BETWEEN |
| `FieldOperators` | Semua operator yang digabungkan untuk nilai field |

## createRepositoryFactory {#createrepositoryfactory}

Membuat factory repositori bertipe yang menyediakan metode untuk membuat masing-masing repositori.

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

:::note{title="DialectConfig sudah usang"}
`DialectConfig` adalah pembungkus lama di sekitar union `Dialect` dan dipertahankan untuk
kompatibilitas ke belakang. Untuk kode baru, impor `Dialect` dari `@kysera/core`
ketika Anda membutuhkan tipe dialek itu sendiri.
:::

**Opsi Skema:**

Opsi `schema` mengaktifkan dukungan skema PostgreSQL untuk aplikasi multi-tenant atau pemisahan domain:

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

### Contoh dengan Zod {#example-with-zod}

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

### Contoh dengan Native Adapter (Tanpa Validasi) {#example-with-native-adapter-no-validation}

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

## Metode Repositori {#repository-methods}

Semua metode repositori bersifat type-safe dan terintegrasi dengan pustaka validasi yang Anda konfigurasikan (Zod, Valibot, TypeBox, atau TypeScript bawaan).

### Operasi Record Tunggal {#single-record-operations}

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

**Integrasi Validasi:**

Metode `create` dan `update` secara otomatis memvalidasi input menggunakan skema yang Anda konfigurasikan:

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

### Operasi Batch {#batch-operations}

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

**Perilaku `bulkCreate`:**

- **PostgreSQL/SQLite:** Menggunakan satu kueri `INSERT ... RETURNING` untuk efisiensi.
- **MySQL:** Menyisipkan record satu per satu di dalam transaksi otomatis (MySQL tidak mendukung `RETURNING`). Jika ada penyisipan yang gagal, seluruh batch akan di-rollback.

**Perilaku `bulkUpdate`:**

- Pembaruan diproses **secara berurutan** (satu per satu, bukan paralel).
- Jika ada record yang tidak ditemukan, `NotFoundError` langsung dilemparkan dan pembaruan yang tersisa dilewati.
- Untuk atomisitas, bungkus di dalam transaksi: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — callback harus menggunakan repositori yang terikat transaksi (pemanggilan repo luar akan keluar dari transaksi dan, sejak kysely 0.29, menyebabkan deadlock pada SQLite koneksi tunggal)

### Operasi Kueri {#query-operations}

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

### find() yang Ditingkatkan dengan Operator {#enhanced-find-with-operators}

Metode `find()` mendukung operator kueri bergaya MongoDB untuk pemfilteran, pengurutan, dan pemilihan kolom tingkat lanjut:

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

**Operator yang Didukung:**

| Operator | Deskripsi | Contoh |
|----------|-------------|---------|
| `$eq` | Sama dengan | `{ status: { $eq: 'active' } }` |
| `$ne` | Tidak sama dengan | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Lebih besar dari | `{ age: { $gt: 18 } }` |
| `$gte` | Lebih besar dari atau sama dengan | `{ age: { $gte: 18 } }` |
| `$lt` | Kurang dari | `{ price: { $lt: 100 } }` |
| `$lte` | Kurang dari atau sama dengan | `{ price: { $lte: 100 } }` |
| `$in` | Nilai ada dalam array | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Nilai tidak ada dalam array | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Pola SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE tidak peka huruf besar/kecil (semua dialek) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Mengandung substring | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Diawali dengan | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Diakhiri dengan | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Nilai di antara rentang | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Adalah NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Adalah NOT NULL | `{ email: { $isNotNull: true } }` |
| `$or` | OR logika | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | AND logika | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Semantik NULL MongoDB"}
`$ne` dan `$nin` mengikuti semantik MongoDB: baris dengan kolom bernilai `NULL`
**cocok**. Kysera mengompilasinya menjadi `(col <> ? OR col IS NULL)` dan
`(col NOT IN (...) OR col IS NULL)` — SQL `<>` / `NOT IN` biasa akan membuang
baris NULL secara diam-diam. Untuk turut mengecualikan NULL, tambahkan `null` ke daftar
(`$nin: [x, null]`) atau gabungkan dengan `$isNotNull: true`. Secara simetris,
`$in: [x, null]` mencocokkan baris NULL, dan `$ne: null` dikompilasi menjadi `IS NOT NULL`.
:::

**Contoh:**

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

**Penanganan Null:**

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

**Menggabungkan Operator:**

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

### Paginasi {#pagination}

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

### Dukungan Transaksi {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Membuat beberapa repositori sekaligus untuk dukungan transaksi. Helper ini menyediakan pola yang rapi untuk mengelola beberapa repositori dengan executor bersama.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Contoh {#example}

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

Membuat wadah plugin (pengelola repositori) dengan dukungan plugin. Terlepas dari namanya, `createORM` bukanlah ORM tradisional — ini adalah wadah plugin ringan yang mengelola repositori dan menyediakan eksekusi plugin terpadu melalui `@kysera/executor`.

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

:::note{title="Tipe terdeklarasi vs runtime"}
`PluginOrm.executor` (dan executor yang diteruskan ke factory repositori)
dideklarasikan sebagai `Kysely<DB>` biasa sehingga kode bertipe Kysely yang ada menerimanya tanpa
cast. Saat runtime, ini adalah executor sadar-plugin yang dibuat oleh
`createExecutor()` — gunakan `isKyseraExecutor()` / `getPlugins()` dari
`@kysera/executor` untuk mengintrospeksinya.
:::

**Parameter:**

- `db` - Instans basis data Kysely atau KyseraExecutor (jika executor diteruskan, plugin-nya akan digunakan)
- `plugins` - Array opsional plugin yang akan diterapkan (digabungkan dengan plugin executor jika executor diteruskan)

**Mengembalikan:** `Promise<PluginOrm<DB>>` - Wadah plugin dengan executor dan factory repositori

**Apa itu createORM?**

`createORM` adalah **wadah plugin** dan **pengelola repositori**, bukan ORM tradisional. Ini menyediakan:

- Inisialisasi plugin dan manajemen siklus hidup
- Intersepsi kueri terpadu di seluruh repositori
- Factory repositori dengan ekstensi plugin
- Dukungan transaksi untuk pola Repository maupun DAL

**Cara kerjanya:**

1. Membuat executor sadar-plugin menggunakan `createExecutor(db, plugins)` dari `@kysera/executor`
2. Plugin divalidasi, dependensinya diselesaikan, dan diinisialisasi
3. Interceptor kueri (`interceptQuery`) diterapkan secara otomatis melalui fungsi `applyPlugins`
4. Ekstensi repositori (`extendRepository`) menambahkan metode kustom selama `createRepository`
5. Menyediakan `createContext()` untuk integrasi DAL dan `transaction()` untuk pola CQRS-lite

### Contoh Dasar {#basic-example}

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

### Pola CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Gabungkan Repository (untuk operasi tulis dengan validasi) dan DAL (untuk pembacaan kompleks) dalam transaksi yang sama:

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

### Lanjutan: Pola Shared Executor {#advanced-shared-executor-pattern}

Untuk kontrol dan penggunaan kembali yang maksimal, buat executor terlebih dahulu dan bagikan di seluruh pola Repository dan DAL:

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

**Manfaat shared executor:**

- Sumber kebenaran tunggal untuk konfigurasi plugin
- Interceptor kueri bekerja secara konsisten baik di Repository maupun DAL
- Performa lebih baik (plugin diinisialisasi sekali)
- Pengujian lebih mudah (mock executor cukup sekali)

## Adapter Validasi {#validation-adapters}

Kysera Repository mendukung beberapa pustaka validasi melalui adapter. Hal ini menghilangkan ketergantungan vendor dan memungkinkan Anda memilih pustaka validasi pilihan Anda.

### Antarmuka ValidationSchema {#validationschema-interface}

Semua adapter mengimplementasikan antarmuka terpadu ini:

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

Tanpa validasi runtime — hanya type casting. Gunakan saat Anda memercayai sumber data Anda.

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

Buat adapter validasi Anda sendiri dari fungsi validasi sederhana:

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

Fungsi helper yang disederhanakan untuk membuat satu repositori dengan plugin. Ini adalah pembungkus praktis di sekitar `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Contoh Dasar {#basic-example-1}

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

**Kapan digunakan:**

- Pengaturan satu repositori sederhana dengan plugin
- Anda tidak membutuhkan integrasi DAL
- Anda menginginkan boilerplate minimal

**Gunakan `createORM()` sebagai gantinya ketika:**

- Membuat beberapa repositori dengan plugin bersama
- Anda membutuhkan integrasi DAL (`createContext`, `transaction`)
- Anda menginginkan dukungan pola CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Kelas dasar abstrak untuk repositori yang memerlukan penanganan transaksi yang bersih melalui peralihan executor.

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

### Contoh Penggunaan {#example-usage}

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

**Keuntungan:**

- API bersih: Tidak ada parameter `executor` di setiap metode
- Type-safe: `withExecutor()` mengembalikan tipe repositori yang sama dengan semua metodenya
- Mempertahankan instance: Properti dan metode kustom tetap dipertahankan

## Helper Upsert {#upsert-helpers}

`upsert` dan `upsertMany` menjalankan `INSERT ... ON CONFLICT (...) DO UPDATE` di PostgreSQL dan SQLite. Gunakan primary key atau unique constraint sebagai target konflik. Opsi `returning: true` memerlukan versi basis data yang mendukung `RETURNING`.

`ON DUPLICATE KEY UPDATE` milik MySQL dapat mencocokkan indeks unik mana pun, sehingga tidak dapat menyatakan target konflik eksplisit yang diperlukan oleh helper ini. Jangan gunakan kedua helper ini dengan MySQL atau SQL Server. Jika aplikasi MySQL Anda memang sengaja menerima unique key mana pun yang cocok, gunakan `onDuplicateKeyUpdate()` dari Kysely secara langsung.

### upsert {#upsert}

Berikan instance Kysely atau transaksi, nama tabel, satu baris data, dan sekumpulan opsi. Kolom input menggunakan tipe `Insertable` dari Kysely. Hasilnya menggunakan `Selectable`, sehingga kolom yang dihasilkan otomatis memiliki tipe baca basis datanya.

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

| Opsi | Perilaku |
| --- | --- |
| `conflictColumns` | Array nama kolom yang wajib diisi, dapat berupa composite key jika diperlukan. |
| `updateColumns` | Berikan daftar yang tidak kosong untuk membatasi pembaruan. Secara bawaan, semua kolom yang diberikan kecuali kolom konflik akan diperbarui. |
| `returning` | Bawaannya `false`, yang menghasilkan `undefined`. Berikan `true` untuk meminta baris yang disisipkan atau diperbarui. |

### upsertMany {#upsertmany}

Berikan array baris dengan bentuk yang sama. Secara bawaan, baris pertama menentukan kolom mana yang diperbarui, tidak termasuk target konflik. Setiap pembaruan membaca nilainya dari baris `excluded` yang sesuai. Gunakan `updateColumns` untuk menentukan daftar bersama secara eksplisit.

| Opsi | Tipe kembalian | Input kosong |
| --- | --- | --- |
| `returning` dihilangkan atau `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Contoh Upsert {#upsert-examples}

Contoh ini mengasumsikan adanya unique constraint pada `users.email`.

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

Gunakan unique key pada `where` dan berikan status saat ini serta status target yang diperlukan. `UPDATE` bersyarat hanya berlaku untuk baris dalam status yang diharapkan. Kondisi `where` yang terlalu luas dapat mengubah banyak baris meskipun helper ini hanya mengembalikan satu baris.

Secara bawaan, helper ini menggunakan `UPDATE ... RETURNING`. Hasil `null` berarti tidak ada baris yang dikembalikan — key mungkin tidak ditemukan atau statusnya mungkin sudah berubah. Di Kysera 0.10.7, `returning: false` memeriksa jumlah baris yang terpengaruh terlebih dahulu. Jika pembaruan tidak mengubah baris apa pun, helper mengembalikan `null` tanpa melakukan pembacaan. Jika tidak, helper membaca baris tersebut menggunakan key dan status target yang sama. Status target diprioritaskan di atas field `additionalUpdates` yang bertentangan. Perubahan lain dapat terjadi di antara pernyataan-pernyataan ini. Gunakan transaksi apabila status yang dikembalikan dan operasi berikutnya harus konsisten.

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

Tabel di bawah ini menggunakan primary key pada `id`. Mencoba ulang klaim yang sama terhadap baris yang sudah berstatus `processing` tidak akan berhasil memenangkan pembaruan bersyarat.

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

Ini menjaga transisi status basis data. Untuk operasi eksternal seperti mengirim pembayaran, gunakan juga idempotency key atau transactional outbox.

## TableOperations {#tableoperations}

Antarmuka tingkat rendah untuk operasi basis data. Digunakan secara internal oleh `createBaseRepository`, tetapi dapat digunakan secara langsung untuk implementasi repositori kustom.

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

**Dukungan Skema:**

Saat `options.schema` diberikan, semua kueri secara otomatis dibatasi cakupannya ke skema PostgreSQL tersebut menggunakan `.withSchema()` dari Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Contoh: Repositori Kustom {#example-custom-repository}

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

### Contoh: Multi-Tenant dengan Skema {#example-multi-tenant-with-schema}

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

## Antarmuka BaseRepository {#baserepository-interface}

Antarmuka repositori inti yang diimplementasikan oleh semua repositori:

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

## Integrasi Plugin {#plugin-integration}

### Jenis Plugin {#plugin-types}

Plugin dapat menyediakan dua jenis fungsionalitas:

1. **Query Interceptor** (`interceptQuery`) - Memodifikasi kueri sebelum eksekusi
   - Contoh: penyaringan soft-delete, kebijakan RLS
   - Bekerja dengan pola Repository maupun DAL
   - Diterapkan secara otomatis oleh executor yang mendukung plugin

2. **Ekstensi Repositori** (`extendRepository`) - Menambahkan metode ke repositori
   - Contoh: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Hanya bekerja dengan pola Repository
   - Diterapkan oleh `createORM` saat pembuatan repositori

### Alur Eksekusi Plugin {#plugin-execution-flow}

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

### Bekerja dengan Executor {#working-with-executor}

Anda dapat mengakses executor di baliknya dari manajer repositori:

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

### Propagasi Plugin Transaksi {#transaction-plugin-propagation}

Plugin secara otomatis diteruskan ke seluruh transaksi:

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

## Jenis Primary Key {#primary-key-types}

Kysera Repository mendukung berbagai konfigurasi primary key:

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

### Bekerja dengan Composite Key {#working-with-composite-keys}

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

Mengekstrak nilai primary key dari baris atau entitas — berupa skalar untuk key satu kolom, atau objek untuk composite key:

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

## Keamanan Kolom Dinamis {#dynamic-column-safety}

Metode repositori yang menerima nama kolom dinamis (kondisi `find`, string `orderBy`, `selectWhere`, …) memvalidasinya sebelum mencapai SQL. Guard tersebut diekspor untuk digunakan dalam kode kueri kustom:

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

`ColumnValidationOptions` berbentuk `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` — validasi aktif secara bawaan dan cukup ringan untuk tetap diaktifkan di produksi. Nilai `orderBy` dinamis yang bukan pengenal biasa (misalnya `'name desc'`) akan melempar galat alih-alih dikirim ke basis data, yang juga mencegah mode kegagalan SQLite di mana nilai tersebut akan diperlakukan sebagai literal string.

## Pola CQRS-lite {#cqrs-lite-pattern}

Gunakan `orm.createContext()` dan `orm.transaction()` untuk memadukan pola Repository (penulisan dengan validasi) dan DAL (pembacaan kompleks):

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

**Keuntungan:**

- Repository untuk CRUD dengan validasi dan type safety
- DAL untuk kueri kompleks dengan fleksibilitas penuh Kysely
- Plugin bersama di kedua pola (soft-delete, RLS, dll.)
- Transaksi tunggal untuk menjaga konsistensi

## Kontrol Validasi {#validation-control}

Validasi repositori dikendalikan **per repositori** melalui opsi konfigurasi — variabel lingkungan tidak pernah mengubah perilaku repositori yang dibuat oleh factory:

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

- **Validasi input** (`create`, `update`, dan varian massal) berjalan melalui `schemas.create` / `schemas.update` kecuali `validationStrategy: 'none'` diatur.
- **Validasi output** mem-parse ulang baris yang dipetakan menggunakan `schemas.entity`, hanya ketika `validateDbResults` bernilai `true`. Nilai bawaannya diturunkan dari `NODE_ENV` saat pembuatan repositori (`'development'` → aktif, selain itu → nonaktif).

Variabel lingkungan `KYSERA_VALIDATION_MODE` **hanya** memengaruhi helper mandiri `shouldValidate()` dan `createValidator().validateConditional()` — variabel ini tidak pernah diperiksa oleh repositori yang dibuat oleh factory:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Dukungan Basis Data {#database-support}

| Fitur          | PostgreSQL   | MySQL                           | SQLite       |
| -------------- | ------------ | ------------------------------- | ------------ |
| RETURNING      | Bawaan       | Diemulasikan (insert + refetch) | Bawaan       |
| Sisip Massal   | Kueri tunggal | Baris per baris dalam transaksi | Kueri tunggal |
| Composite Key  | ✓            | ✓                               | ✓            |
| UUID           | ✓            | ✓                               | ✓            |
| Paginasi       | LIMIT/OFFSET | LIMIT/OFFSET                    | LIMIT/OFFSET |

**Catatan:**

- Untuk operasi insert dan update repositori MySQL biasa, Kysera mengambil ulang rekaman berdasarkan primary key (menggunakan `insertId` untuk key auto-increment). Perilaku ini tidak berlaku untuk [helper upsert](#upsert-helpers) atau `atomicStatusTransition`.
- Sisip massal MySQL berjalan baris per baris di dalam transaksi otomatis dan di-rollback secara keseluruhan jika gagal — lihat [perilaku `bulkCreate`](#batch-operations).
- `'mssql'` diterima sebagai nilai `DialectConfig`, tetapi operasi repositori tidak memiliki jalur kode khusus MSSQL (khususnya, tidak ada penanganan klausa OUTPUT).
- `paginate()` dan `paginateCursor()` selalu menghasilkan `ORDER BY`, dengan `orderBy` bawaan ke kolom primary key pertama jika tidak diberikan. `find({ limit, offset })` tidak menambahkan pengurutan bawaan — berikan `orderBy` atau `sort` untuk halaman yang deterministik.
- Nilai boolean dikembalikan sebagaimana disediakan oleh driver (misalnya `1`/`0` di MySQL dan SQLite) — Kysera tidak melakukan normalisasi apa pun; konversikan di `mapRow` jika entitas Anda menggunakan `boolean`.
- Semua basis data mendukung composite primary key.

Lihat [Factory](/id/docs/api/repository/factory), [Validasi](/id/docs/api/repository/validation), dan [Tipe](/id/docs/api/repository/types) untuk detail lebih lanjut.
