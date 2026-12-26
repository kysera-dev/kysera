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
description: "Repository 模式套件 API 參考"
slug: "/zh-tw/docs/api/repository"
locale: "zh-tw"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

具備無關驗證設計（validation-agnostic）的型別安全 Repository 模式實作。支援 Zod、Valibot、TypeBox 或原生 TypeScript 驗證。

## 安裝 {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## 概覽 {#overview}

**相依套件：** @kysera/executor、@kysera/dal、@kysera/core
**同儕相依套件（Peer Dependencies）：** kysely >=0.29.0、zod ^4.3.6（選用）

:::tip{title="統一執行層"}
`@kysera/repository` 底層使用 `@kysera/executor` 來管理外掛。外掛透過查詢攔截（`interceptQuery`）與 Repository 擴充（`extendRepository`）運作。查詢攔截器同時適用於 Repository 與 DAL 模式；Repository 擴充則僅適用於 Repository 模式。
:::

## 核心匯出 {#core-exports}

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

:::note{title="運算子錯誤"}
遇到未知的運算子名稱（例如 `$regex`）時會拋出 `InvalidOperatorError`，
而當有效運算子收到格式錯誤的值（例如 `$in` 未傳入陣列、`$between` 未傳入雙元素元組、字串運算子收到非字串、`$isNull` 收到非布林值）時則會拋出 `InvalidOperatorValueError`。
兩者都會明確失敗，而非靜默忽略篩選條件（否則會回傳整張資料表）。詳見[查詢運算子](/zh-tw/docs/api/repository/operators#error-handling)。
:::

| 匯出 | 用途 |
| --- | --- |
| `normalizeSchema` | 將任何類似 schema 的物件正規化為 ValidationSchema。 |
| `ValidationIssue` | 驗證問題詳細資訊 |
| `isOperatorObject` | 檢查值是否為運算子物件（包含以 $ 為前綴的鍵） |
| `isValidOperator` | 檢查鍵是否為有效的運算子 |
| `isLogicalOperator` | 檢查鍵是否為邏輯運算子（`$or`、`$and`） |
| `hasOperators` | 檢查 where 子句是否使用任何運算子（相對於單純等值比較） |
| `validateOperators` | 驗證 where 子句中的所有運算子 |
| `extractColumns` | 從 where 子句中擷取欄位名稱（用於驗證） |
| `applyCondition` | 解析條件值並套用至 query builder |
| `applyWhereClause` | 將 where 子句（支援 `$or`/`$and`）套用至 expression builder |
| `ALL_OPERATORS` | 所有有效運算子（用於驗證） |
| `COMPARISON_OPERATORS` | 所有支援的比較運算子 |
| `ARRAY_OPERATORS` | 所有支援的陣列運算子 |
| `STRING_OPERATORS` | 所有支援的字串運算子 |
| `NULL_OPERATORS` | 所有支援的 null 運算子 |
| `RANGE_OPERATORS` | 範圍運算子 |
| `LOGICAL_OPERATORS` | 邏輯運算子 |
| `SortSpec` | 單一排序規格 |
| `ComparisonOperators` | 適用於數值與可比較值的比較運算子 |
| `ArrayOperators` | 適用於 IN/NOT IN 查詢的陣列運算子 |
| `StringOperators` | 字串模式比對運算子 |
| `NullOperators` | Null 檢查運算子 |
| `RangeOperator` | 適用於 BETWEEN 查詢的範圍運算子 |
| `FieldOperators` | 欄位值可用的所有運算子組合 |

## createRepositoryFactory {#createrepositoryfactory}

建立型別化的 Repository 工廠函式，提供建立個別 Repository 的方法。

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

:::note{title="DialectConfig 已棄用"}
`DialectConfig` 是 `Dialect` 聯集型別的舊版包裝，僅為維持向下相容而保留。對於新程式碼，當你需要方言型別本身時，請直接從 `@kysera/core` 匯入 `Dialect`。
:::

**Schema 選項：**

`schema` 選項可為多租戶應用程式或領域隔離啟用 PostgreSQL schema 支援：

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

### 使用 Zod 的範例 {#example-with-zod}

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

### 使用 Native Adapter（無驗證）的範例 {#example-with-native-adapter-no-validation}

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

## Repository 方法 {#repository-methods}

所有 Repository 方法皆為型別安全，並能與你所設定的驗證函式庫（Zod、Valibot、TypeBox 或原生 TypeScript）整合。

### 單筆記錄操作 {#single-record-operations}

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

**驗證整合：**

`create` 與 `update` 方法會自動使用你設定的 schema 來驗證輸入資料：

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

### 批次操作 {#batch-operations}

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

**`bulkCreate` 行為：**

- **PostgreSQL/SQLite：** 使用單一 `INSERT ... RETURNING` 查詢以提高效率。
- **MySQL：** 在自動交易內逐筆插入記錄（MySQL 不支援 `RETURNING`）。若任何一筆插入失敗，整個批次將會回滾。

**`bulkUpdate` 行為：**

- 更新會以**循序**方式處理（一次一筆，而非並行）。
- 若找不到任何一筆記錄，會立即拋出 `NotFoundError`，並略過剩餘的更新。
- 若需保證原子性，請將其包裹在交易中：`await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` —— 回呼函式必須使用已綁定交易的 Repository（呼叫外部 repo 會脫離該交易，且自 kysely 0.29 起會在單一連線的 SQLite 上造成死鎖）。

### 查詢操作 {#query-operations}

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

### 支援運算子的強化 find() {#enhanced-find-with-operators}

`find()` 方法支援 MongoDB 風格的查詢運算子，以進行進階篩選、排序與欄位選取：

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

**支援的運算子：**

| 運算子 | 說明 | 範例 |
|----------|-------------|---------|
| `$eq` | 等於 | `{ status: { $eq: 'active' } }` |
| `$ne` | 不等於 | `{ status: { $ne: 'deleted' } }` |
| `$gt` | 大於 | `{ age: { $gt: 18 } }` |
| `$gte` | 大於或等於 | `{ age: { $gte: 18 } }` |
| `$lt` | 小於 | `{ price: { $lt: 100 } }` |
| `$lte` | 小於或等於 | `{ price: { $lte: 100 } }` |
| `$in` | 值在陣列中 | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | 值不在陣列中 | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | SQL LIKE 模式 | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | 不區分大小寫的 LIKE（所有方言適用） | `{ name: { $ilike: '%john%' } }` |
| `$contains` | 包含子字串 | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | 開頭為 | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | 結尾為 | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | 值介於範圍內 | `{ price: { $between: [10, 100] } }` |
| `$isNull` | 為 NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | 不為 NULL | `{ email: { $isNotNull: true } }` |
| `$or` | 邏輯 OR | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | 邏輯 AND | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="MongoDB NULL 語意"}
`$ne` 與 `$nin` 遵循 MongoDB 語意：該欄位為 `NULL` 的資料列**會符合條件**。Kysera 會將其編譯為 `(col <> ? OR col IS NULL)` 與 `(col NOT IN (...) OR col IS NULL)` —— 單純的 SQL `<>` / `NOT IN` 會靜默忽略 NULL 資料列。若要同時排除 NULL，請將 `null` 加入清單中（`$nin: [x, null]`）或搭配 `$isNotNull: true` 使用。相對地，`$in: [x, null]` 會比對 NULL 資料列，而 `$ne: null` 會編譯為 `IS NOT NULL`。
:::

**範例：**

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

**Null 處理：**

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

**組合運算子：**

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

### 分頁 {#pagination}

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

### 交易支援 {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

一次建立多個 Repository 以支援交易。此輔助函式提供了一種簡潔的模式，用於透過共用的執行器管理多個 Repository。

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### 範例 {#example}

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

建立支援外掛的外掛容器（Repository 管理器）。儘管名為 `createORM`，它並不是傳統的 ORM —— 而是一個輕量級的外掛容器，透過 `@kysera/executor` 來管理 Repository 並提供統一的外掛執行機制。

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

:::note{title="宣告型別與執行時期型別"}
`PluginOrm.executor`（以及傳遞給 Repository 工廠的 executor）被宣告為一般的 `Kysely<DB>`，好讓既有的 Kysely 型別程式碼無需轉型即可接受它。在執行時期，它是由 `createExecutor()` 建立的具備外掛感知能力的執行器 —— 請使用 `@kysera/executor` 的 `isKyseraExecutor()` / `getPlugins()` 來進行檢視。
:::

**參數：**

- `db` - Kysely 資料庫實例或 KyseraExecutor（若傳入 executor，則會沿用其外掛）
- `plugins` - 選用的外掛陣列，將套用於執行器上（若傳入 executor，則會與該 executor 的外掛合併）

**回傳：** `Promise<PluginOrm<DB>>` - 包含執行器與 Repository 工廠的外掛容器

**什麼是 createORM？**

`createORM` 是一個**外掛容器**與 **Repository 管理器**，而非傳統的 ORM。它提供：

- 外掛初始化與生命週期管理
- 跨 Repository 的統一查詢攔截
- 具備外掛擴充能力的 Repository 工廠
- 同時支援 Repository 與 DAL 模式的交易功能

**運作方式：**

1. 使用 `@kysera/executor` 的 `createExecutor(db, plugins)` 建立具備外掛感知能力的執行器
2. 驗證外掛、解析相依性並進行初始化
3. 透過 `applyPlugins` 函式自動套用查詢攔截器（`interceptQuery`）
4. 在 `createRepository` 期間透過 Repository 擴充（`extendRepository`）新增自訂方法
5. 提供用於 DAL 整合的 `createContext()` 與用於 CQRS-lite 模式的 `transaction()`

### 基本範例 {#basic-example}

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

### CQRS-lite 模式：Repository + DAL {#cqrs-lite-pattern-repository--dal}

在同一個交易中混合使用 Repository（用於含驗證的寫入）與 DAL（用於複雜的讀取）：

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

### 進階：共用 Executor 模式 {#advanced-shared-executor-pattern}

為了獲得最大的控制權與重用性，可先建立一個執行器並在 Repository 與 DAL 模式間共用：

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

**共用執行器的優勢：**

- 外掛組態的單一事實來源（Single source of truth）
- 查詢攔截器在 Repository 與 DAL 中一致運作
- 更好的效能（外掛僅初始化一次）
- 更容易測試（只需模擬一次執行器）

## 驗證配接器（Validation Adapters） {#validation-adapters}

Kysera Repository 透過配接器支援多種驗證函式庫，藉此消除廠商鎖定並讓你自由選擇偏好的驗證函式庫。

### ValidationSchema 介面 {#validationschema-interface}

所有配接器皆實作此統一介面：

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

不進行執行時期驗證 —— 僅做型別轉型。適合在你完全信任資料來源時使用。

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

從簡單的驗證函式建立你自己的驗證配接器：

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

用於建立單一附帶外掛之 Repository 的簡化輔助函式。這是 `createORM` 的便利包裝函式。

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### 基本範例 {#basic-example-1}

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

**適用時機：**

- 簡單且附帶外掛的單一 Repository 設定
- 不需要 DAL 整合
- 希望將樣板程式碼降至最低

**改用 `createORM()` 的時機：**

- 建立多個共用外掛的 Repository
- 需要 DAL 整合（`createContext`、`transaction`）
- 需要支援 CQRS-lite 模式
## ContextAwareRepository {#contextawarerepository}

透過切換執行器（executor）來實現簡潔交易處理的儲存庫（Repository）抽象基底類別。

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

### 使用範例 {#example-usage}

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

**優點：**

- 簡潔的 API：無需在每個方法中傳入 `executor` 參數
- 型別安全：`withExecutor()` 會回傳包含所有方法的相同儲存庫型別
- 保留實例：自訂屬性與方法皆會保留

## Upsert 輔助函式 {#upsert-helpers}

`upsert` 與 `upsertMany` 會在 PostgreSQL 與 SQLite 上發出 `INSERT ... ON CONFLICT (...) DO UPDATE`。請使用主鍵或唯一約束作為衝突目標（conflict target）。選用的 `returning: true` 需要支援 `RETURNING` 的資料庫版本。

MySQL 的 `ON DUPLICATE KEY UPDATE` 會比對任意唯一索引，無法表達這些輔助函式所需的明確衝突目標。請勿在 MySQL 或 SQL Server 中使用這兩個輔助函式。若您的 MySQL 應用程式刻意接受比對任何符合的唯一鍵，請直接使用 Kysely 的 `onDuplicateKeyUpdate()`。

### upsert {#upsert}

傳入 Kysely 實例或交易（transaction）、資料表名稱、一筆資料列及一組選項。輸入欄位使用 Kysely 的 `Insertable` 型別；回傳結果使用 `Selectable`，因此自動產生的欄位會具備其資料庫讀取型別。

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

| 選項 | 行為 |
| --- | --- |
| `conflictColumns` | 必填的欄位名稱陣列，若有需要可傳入複合鍵（composite key）。 |
| `updateColumns` | 傳入非空陣列以限制更新的欄位。預設會更新除了衝突欄位之外的所有已提供欄位。 |
| `returning` | 預設為 `false`，此時會解析為 `undefined`。傳入 `true` 即可要求回傳新增或更新後的資料列。 |

### upsertMany {#upsertmany}

傳入具有相同結構的資料列陣列。預設情況下，第一筆資料列會決定要更新哪些欄位（排除衝突目標）。每次更新都會從對應的 `excluded` 資料列讀取其值。請使用 `updateColumns` 明確指定共用的欄位清單。

| 選項 | 回傳型別 | 空輸入 |
| --- | --- | --- |
| 省略 `returning` 或設為 `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Upsert 範例 {#upsert-examples}

此範例假設 `users.email` 上設有唯一約束。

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

在 `where` 中使用唯一鍵，並提供所需的目前狀態與目標狀態。條件式 `UPDATE` 只會套用到處於預期狀態的資料列。範圍過廣的 `where` 可能會變更複數筆資料列，即使此輔助函式只會回傳一筆。

預設情況下，此輔助函式會使用 `UPDATE ... RETURNING`。回傳 `null` 表示沒有回傳任何資料列——可能是該鍵不存在，或其狀態已經變更。在 Kysera 0.10.7 中，`returning: false` 會先檢查受影響的資料列數；若該次更新未變更任何資料列，輔助函式會直接回傳 `null` 而不執行讀取，否則會以相同的鍵與目標狀態讀取該資料列。目標狀態會優先於互相衝突的 `additionalUpdates` 欄位。在這兩個陳述式之間仍可能發生其他變更；當回傳的狀態與後續操作必須保持一致時，請使用交易。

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

下表在 `id` 上使用主鍵。對已經處於 `processing` 狀態的資料列重試相同的認領（claim）操作時，將無法贏得條件式更新。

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

這能保護資料庫層級的狀態轉換。對於發送付款等外部操作，請一併搭配冪等鍵（idempotency key）或交易式寄件匣（transactional outbox）模式。

## TableOperations {#tableoperations}

資料庫操作的底層介面。由 `createBaseRepository` 在內部使用，但也可直接用於自訂儲存庫實作。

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

**Schema 支援：**

當提供 `options.schema` 時，所有查詢都會透過 Kysely 的 `.withSchema()` 自動限定於該 PostgreSQL schema 範圍內：

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### 範例：自訂儲存庫 {#example-custom-repository}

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

### 範例：使用 Schema 實現多租戶 {#example-multi-tenant-with-schema}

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

## BaseRepository 介面 {#baserepository-interface}

所有儲存庫實作的核心儲存庫介面：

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

## 外掛程式整合 {#plugin-integration}

### 外掛程式類型 {#plugin-types}

外掛程式（Plugin）可提供兩種類型的功能：

1. **查詢攔截器（Query Interceptors）**（`interceptQuery`）- 在查詢執行前進行修改
   - 範例：軟刪除（soft-delete）過濾、RLS 原則
   - 同時適用於 Repository 與 DAL 模式
   - 由具備外掛程式感知能力的執行器（executor）自動套用

2. **儲存庫擴充（Repository Extensions）**（`extendRepository`）- 為儲存庫新增方法
   - 範例：`repo.softDelete()`、`repo.restore()`、`repo.getAuditHistory()`
   - 僅適用於 Repository 模式
   - 由 `createORM` 在建立儲存庫期間套用

### 外掛程式執行流程 {#plugin-execution-flow}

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

### 使用執行器 {#working-with-executor}

您可以從儲存庫管理器存取底層執行器：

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

### 交易中的外掛程式傳遞 {#transaction-plugin-propagation}

外掛程式會自動透過交易（transaction）傳遞：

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

## 主鍵類型 {#primary-key-types}

Kysera Repository 支援多種主鍵設定：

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

### 使用複合鍵 {#working-with-composite-keys}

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

從資料列或實體中擷取主鍵值——單欄主鍵會回傳純量（scalar），複合鍵則回傳物件：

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

## 動態欄位安全性 {#dynamic-column-safety}

接受動態欄位名稱的儲存庫方法（`find` 條件、`orderBy` 字串、`selectWhere` 等），會在欄位名稱進入 SQL 之前進行驗證。相關的防護介面已匯出，供您在自訂查詢程式碼中使用：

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

`ColumnValidationOptions` 的結構為 `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` —— 驗證預設為開啟，且效能開銷極低，足以在正式環境（production）中保持啟用。若動態 `orderBy` 值不是單純的識別字（例如 `'name desc'`），將會拋出錯誤而不會送往資料庫，這也能防止 SQLite 將此類字串當作字串常值（string literal）處理的失敗模式。

## CQRS-lite 模式 {#cqrs-lite-pattern}

使用 `orm.createContext()` 與 `orm.transaction()` 來混用 Repository（具備驗證的寫入）與 DAL（複雜讀取）模式：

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

**優點：**

- 使用 Repository 進行具備驗證與型別安全的 CRUD 操作
- 使用 DAL 進行具備完整 Kysely 彈性的複雜查詢
- 兩種模式共用外掛程式（軟刪除、RLS 等）
- 透過單一交易確保一致性

## 驗證控制 {#validation-control}

儲存庫的驗證是**針對每個儲存庫**透過設定選項來控制的——環境變數永遠不會改變由工廠函式建立的儲存庫行為：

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

- **輸入驗證**（`create`、`update` 與批次變體方法）會透過 `schemas.create` / `schemas.update` 執行，除非設定了 `validationStrategy: 'none'`。
- **輸出驗證**僅在 `validateDbResults` 為 `true` 時，使用 `schemas.entity` 重新解析對應後的資料列。其預設值會在建立儲存庫時根據 `NODE_ENV` 推導（`'development'` → 開啟，其他值 → 關閉）。

`KYSERA_VALIDATION_MODE` 環境變數**只會**影響獨立的輔助函式 `shouldValidate()` 與 `createValidator().validateConditional()`——由工廠函式建立的儲存庫永遠不會讀取此變數：

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## 資料庫支援 {#database-support}

| 功能 | PostgreSQL | MySQL | SQLite |
| --- | --- | --- | --- |
| RETURNING | 原生支援 | 模擬支援（新增後重新查詢） | 原生支援 |
| 批次新增（Bulk Insert） | 單一查詢 | 在交易中逐筆執行 | 單一查詢 |
| 複合鍵（Composite Keys） | ✓ | ✓ | ✓ |
| UUID | ✓ | ✓ | ✓ |
| 分頁（Pagination） | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET |

**注意事項：**

- 對於一般的 MySQL 儲存庫新增與更新操作，Kysera 會依主鍵重新擷取記錄（對自動遞增主鍵使用 `insertId`）。此行為不適用於 [upsert 輔助函式](#upsert-helpers) 或 `atomicStatusTransition`。
- MySQL 批次新增會在自動交易中逐筆執行，若發生失敗將整體回滾——請參閱 [`bulkCreate` 行為](#batch-operations)。
- `DialectConfig` 接受 `'mssql'` 值，但儲存庫操作並未包含 MSSQL 專屬的程式碼路徑（特別是沒有 OUTPUT 子句處理）。
- `paginate()` 與 `paginateCursor()` 總是會產生 `ORDER BY`，在未指定 `orderBy` 時預設使用第一個主鍵欄位。`find({ limit, offset })` 不會加入預設排序——請傳入 `orderBy` 或 `sort` 以取得具決定性的分頁結果。
- 布林值會依照驅動程式提供的形式回傳（例如在 MySQL 與 SQLite 上為 `1`/`0`）——Kysera 不會執行正規化；若您的實體使用 `boolean`，請在 `mapRow` 中進行轉換。
- 所有資料庫皆支援複合主鍵。

更多詳情請參閱 [Factory（工廠函式）](/zh-tw/docs/api/repository/factory)、[Validation（驗證）](/zh-tw/docs/api/repository/validation) 與 [Types（型別）](/zh-tw/docs/api/repository/types)。
