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
description: "リポジトリパターンパッケージの API リファレンス"
slug: "/ja/docs/api/repository"
locale: "ja"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

特定のバリデーションライブラリに依存しない設計の、型安全なリポジトリパターン実装です。Zod、Valibot、TypeBox、またはネイティブの TypeScript バリデーションをサポートします。

## インストール {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## 概要 {#overview}

**依存関係:** @kysera/executor, @kysera/dal, @kysera/core
**ピア依存関係:** kysely >=0.29.0, zod ^4.3.6（オプション）

:::tip{title="統合実行レイヤー"}
`@kysera/repository` は内部でプラグイン管理に `@kysera/executor` を使用しています。プラグインはクエリインターセプト（`interceptQuery`）とリポジトリ拡張（`extendRepository`）を通じて動作します。クエリインターセプターは Repository パターンと DAL パターンの両方に適用されます。リポジトリ拡張は Repository パターンでのみ動作します。
:::

## コアエクスポート {#core-exports}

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

:::note{title="演算子エラー"}
`InvalidOperatorError` は未知の演算子名（例: `$regex`）に対してスローされ、
`InvalidOperatorValueError` は有効な演算子が不正な値を受け取った場合（配列でない `$in`、
2 要素のタプルでない `$between`、文字列でない値を受け取った文字列演算子、
ブール値でない `$isNull`）にスローされます。
どちらもテーブル全体が返されてしまうのを防ぐため、フィルターを黙って無視するのではなく明示的に失敗します。[クエリ演算子](/ja/docs/api/repository/operators#error-handling)を参照してください。
:::

| エクスポート | 目的 |
| --- | --- |
| `normalizeSchema` | あらゆるスキーマライクなオブジェクトを ValidationSchema に正規化します。 |
| `ValidationIssue` | バリデーション問題の詳細 |
| `isOperatorObject` | 値が演算子オブジェクト（`$` プレフィックス付きのキーを持つ）かどうかを確認します |
| `isValidOperator` | キーが有効な演算子かどうかを確認します |
| `isLogicalOperator` | キーが論理演算子（`$or`、`$and`）かどうかを確認します |
| `hasOperators` | WHERE 句で（単純な等価比較ではなく）演算子が使用されているかどうかを確認します |
| `validateOperators` | WHERE 句内のすべての演算子を検証します |
| `extractColumns` | WHERE 句からカラム名を抽出します（検証用） |
| `applyCondition` | 条件値を解析し、クエリビルダーに適用します |
| `applyWhereClause` | WHERE 句（`$or`/`$and` をサポート）を式ビルダーに適用します |
| `ALL_OPERATORS` | すべての有効な演算子（検証用） |
| `COMPARISON_OPERATORS` | サポートされているすべての比較演算子 |
| `ARRAY_OPERATORS` | サポートされているすべての配列演算子 |
| `STRING_OPERATORS` | サポートされているすべての文字列演算子 |
| `NULL_OPERATORS` | サポートされているすべての NULL 演算子 |
| `RANGE_OPERATORS` | 範囲演算子 |
| `LOGICAL_OPERATORS` | 論理演算子 |
| `SortSpec` | 単一のソート仕様 |
| `ComparisonOperators` | 数値および比較可能な値向けの比較演算子 |
| `ArrayOperators` | IN/NOT IN クエリ向けの配列演算子 |
| `StringOperators` | 文字列パターン演算子 |
| `NullOperators` | NULL チェック演算子 |
| `RangeOperator` | BETWEEN クエリ向けの範囲演算子 |
| `FieldOperators` | フィールド値に対するすべての演算子の組み合わせ |

## createRepositoryFactory {#createrepositoryfactory}

個別のリポジトリを作成するためのメソッドを提供する、型付きリポジトリファクトリを作成します。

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

:::note{title="DialectConfig は非推奨です"}
`DialectConfig` は `Dialect` ユニオンのレガシーラッパーであり、後方互換性のために保持されています。
新しいコードでダイアレクトの型自体が必要な場合は、`@kysera/core` から `Dialect` をインポートしてください。
:::

**Schema オプション:**

`schema` オプションを使用すると、マルチテナントアプリケーションやドメイン分離向けに PostgreSQL スキーマサポートを有効にできます：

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

### Zod を使用した例 {#example-with-zod}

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

### ネイティブアダプター（バリデーションなし）を使用した例 {#example-with-native-adapter-no-validation}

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

## リポジトリメソッド {#repository-methods}

すべてのリポジトリメソッドは型安全であり、設定したバリデーションライブラリ（Zod、Valibot、TypeBox、またはネイティブの TypeScript）と統合されます。

### 単一レコード操作 {#single-record-operations}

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

**バリデーション統合:**

`create` および `update` メソッドは、設定されたスキーマを使用して入力を自動的に検証します：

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

### バッチ操作 {#batch-operations}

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

**`bulkCreate` の動作:**

- **PostgreSQL/SQLite:** 効率性を高めるため、単一の `INSERT ... RETURNING` クエリを使用します。
- **MySQL:** 自動トランザクション内でレコードを 1 件ずつ挿入します（MySQL は `RETURNING` をサポートしていないため）。いずれかの挿入が失敗した場合、バッチ全体がロールバックされます。

**`bulkUpdate` の動作:**

- 更新は**順次**（並列ではなく 1 件ずつ）処理されます。
- いずれかのレコードが見つからない場合は直ちに `NotFoundError` がスローされ、残りの更新はスキップされます。
- アトミック性を確保するにはトランザクションでラップします：`await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — コールバックではトランザクションにバインドされたリポジトリを使用する必要があります（外側のリポジトリの呼び出しはトランザクションから外れ、kysely 0.29 以降は単一接続の SQLite でデッドロックを引き起こします）

### クエリ操作 {#query-operations}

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

### 演算子を使用した拡張 find() {#enhanced-find-with-operators}

`find()` メソッドは、高度なフィルタリング、ソート、およびカラム選択のための MongoDB スタイルのクエリ演算子をサポートしています：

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

**サポートされている演算子:**

| 演算子 | 説明 | 例 |
|----------|-------------|---------|
| `$eq` | 等しい | `{ status: { $eq: 'active' } }` |
| `$ne` | 等しくない | `{ status: { $ne: 'deleted' } }` |
| `$gt` | より大きい | `{ age: { $gt: 18 } }` |
| `$gte` | 以上 | `{ age: { $gte: 18 } }` |
| `$lt` | 未満 | `{ price: { $lt: 100 } }` |
| `$lte` | 以下 | `{ price: { $lte: 100 } }` |
| `$in` | 配列内の値と一致 | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | 配列内の値と一致しない | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | SQL LIKE パターン | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | 大文字・小文字を区別しない LIKE（全ダイアレクト対応） | `{ name: { $ilike: '%john%' } }` |
| `$contains` | 部分文字列を含む | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | 指定文字列で始まる | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | 指定文字列で終わる | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | 範囲内の値 | `{ price: { $between: [10, 100] } }` |
| `$isNull` | NULL である | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | NULL でない | `{ email: { $isNotNull: true } }` |
| `$or` | 論理 OR | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | 論理 AND | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="MongoDB の NULL セマンティクス"}
`$ne` と `$nin` は MongoDB のセマンティクスに従い、カラムが `NULL` の行も**一致**します。
Kysera はこれらを `(col <> ? OR col IS NULL)` および `(col NOT IN (...) OR col IS NULL)` にコンパイルします（素の SQL の `<>` や `NOT IN` では NULL 行が黙って除外されてしまいます）。
NULL も除外したい場合は、リストに `null` を追加する（`$nin: [x, null]`）か、`$isNotNull: true` と組み合わせてください。対称的に、`$in: [x, null]` は NULL 行に一致し、`$ne: null` は `IS NOT NULL` にコンパイルされます。
:::

**例:**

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

**NULL の扱い:**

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

**演算子の組み合わせ:**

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

### ページネーション {#pagination}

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

### トランザクションサポート {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

トランザクションサポートのために複数のリポジトリを一度に作成します。このヘルパーは、共有 Executor を使用して複数のリポジトリを管理するためのクリーンなパターンを提供します。

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### 例 {#example}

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

プラグインサポートを備えたプラグインコンテナ（リポジトリマネージャー）を作成します。`createORM` という名前ですが、従来の ORM ではなく、リポジトリを管理し `@kysera/executor` を通じて統合されたプラグイン実行を提供する軽量なプラグインコンテナです。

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

:::note{title="宣言型と実行時の型の違い"}
`PluginOrm.executor`（およびリポジトリファクトリに渡される Executor）は、既存の Kysely 型付きコードがキャストなしで受け入れられるようにプレーンな `Kysely<DB>` として宣言されています。実行時には `createExecutor()` によって作成されたプラグイン対応 Executor になります — イントロスペクションには `@kysera/executor` の `isKyseraExecutor()` / `getPlugins()` を使用してください。
:::

**パラメーター:**

- `db` - Kysely データベースインスタンスまたは KyseraExecutor（Executor が渡された場合、そのプラグインが使用されます）
- `plugins` - 適用するプラグインのオプション配列（Executor が渡された場合、Executor のプラグインとマージされます）

**戻り値:** `Promise<PluginOrm<DB>>` - Executor とリポジトリファクトリを備えたプラグインコンテナ

**createORM とは何か？**

`createORM` は従来の ORM ではなく、**プラグインコンテナ**兼**リポジトリマネージャー**です。次の機能を提供します：

- プラグインの初期化とライフサイクル管理
- リポジトリ全体での統合クエリインターセプト
- プラグイン拡張を備えたリポジトリファクトリ
- Repository パターンと DAL パターンの両方に対するトランザクションサポート

**仕組み:**

1. `@kysera/executor` の `createExecutor(db, plugins)` を使用してプラグイン対応 Executor を作成します
2. プラグインが検証され、依存関係が解決されて初期化されます
3. クエリインターセプター（`interceptQuery`）は `applyPlugins` 関数を介して自動的に適用されます
4. リポジトリ拡張（`extendRepository`）は `createRepository` 時にカスタムメソッドを追加します
5. DAL 統合向けの `createContext()` と CQRS-lite パターン向けの `transaction()` を提供します

### 基本的な例 {#basic-example}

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

### CQRS-lite パターン: Repository + DAL {#cqrs-lite-pattern-repository--dal}

同じトランザクション内で Repository（バリデーション付きの書き込み用）と DAL（複雑な読み取り用）を組み合わせます：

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

### 応用: 共有 Executor パターン {#advanced-shared-executor-pattern}

最大限の制御と再利用性を得るには、まず Executor を作成し、それを Repository パターンと DAL パターンで共有します：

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

**共有 Executor のメリット:**

- プラグイン設定の単一信頼ソース（Single Source of Truth）
- Repository と DAL の両方でクエリインターセプターが一貫して動作
- パフォーマンスの向上（プラグインの初期化が 1 回で済む）
- テストが容易（Executor を一度モックするだけでよい）

## バリデーションアダプター {#validation-adapters}

Kysera Repository はアダプターを通じて複数のバリデーションライブラリをサポートしています。これによりベンダーロックインを解消し、好みのバリデーションライブラリを選択できます。

### ValidationSchema インターフェース {#validationschema-interface}

すべてのアダプターはこの統合インターフェースを実装します：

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

実行時バリデーションは行わず、型キャストのみを行います。データソースを信頼できる場合に使用します。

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

シンプルな検証関数から独自のバリデーションアダプターを作成します：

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

プラグイン付きの単一リポジトリを作成するためのシンプルなヘルパー関数です。これは `createORM` の便利なラッパーです。

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### 基本的な例 {#basic-example-1}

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

**使用する場面:**

- プラグインを使用したシンプルな単一リポジトリのセットアップ
- DAL 統合が不要な場合
- ボイラープレートを最小限に抑えたい場合

**代わりに `createORM()` を使用すべき場面:**

- 共有プラグインを使用して複数のリポジトリを作成する場合
- DAL 統合（`createContext`、`transaction`）が必要な場合
- CQRS-lite パターンのサポートが必要な場合
## ContextAwareRepository {#contextawarerepository}

executor の切り替えによってクリーンなトランザクション処理を行う必要があるリポジトリ向けの抽象基底クラスです。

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

### 使用例 {#example-usage}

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

**メリット:**

- クリーンな API: すべてのメソッドに `executor` パラメーターを渡す必要がありません
- 型安全: `withExecutor()` はすべてのメソッドを備えた同じリポジトリ型を返します
- インスタンスの保持: カスタムプロパティやメソッドがそのまま保持されます

## Upsert ヘルパー {#upsert-helpers}

`upsert` および `upsertMany` は、PostgreSQL と SQLite で `INSERT ... ON CONFLICT (...) DO UPDATE` を発行します。競合対象（conflict target）には主キーまたは一意制約を使用してください。オプションの `returning: true` を使用するには、`RETURNING` をサポートするデータベースバージョンが必要です。

MySQL の `ON DUPLICATE KEY UPDATE` は任意の一意インデックスに一致する可能性があり、これらのヘルパーが必要とする明示的な競合対象を表現できません。そのため、MySQL や SQL Server ではどちらのヘルパーも使用しないでください。MySQL アプリケーションで一致する任意の一意キーを意図的に許容する場合は、Kysely の `onDuplicateKeyUpdate()` を直接使用してください。

### upsert {#upsert}

Kysely インスタンスまたはトランザクション、テーブル名、行データ、およびオプションのセットを渡します。入力カラムには Kysely の `Insertable` 型が使用されます。戻り値には `Selectable` が使用されるため、生成カラムにはデータベース読み取り時の型が適用されます。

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

| オプション | 動作 |
| --- | --- |
| `conflictColumns` | 必須のカラム名配列です。必要に応じて複合キーを指定できます。 |
| `updateColumns` | 更新対象を制限する場合は空でないリストを指定します。デフォルトでは、指定されたカラムのうち競合カラム以外のすべてが更新されます。 |
| `returning` | デフォルトは `false` で、`undefined` に解決されます。挿入または更新された行を取得するには `true` を指定します。 |

### upsertMany {#upsertmany}

同じ構造を持つ行の配列を渡します。デフォルトでは、最初の行に基づいて（競合対象を除く）どのカラムを更新するかが決定されます。各更新は対応する `excluded` 行から値を読み取ります。共通の更新カラムリストを明示的に指定する場合は `updateColumns` を使用してください。

| オプション | 戻り値の型 | 空の入力時 |
| --- | --- | --- |
| `returning` 省略または `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Upsert の例 {#upsert-examples}

この例では、`users.email` に一意制約があることを前提としています。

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

`where` に一意キーを指定し、必要な現在ステータスと遷移先ステータスを渡します。条件付き `UPDATE` は、期待される状態にある行にのみ適用されます。範囲の広い `where` を指定すると、ヘルパーが返すのは 1 行のみであっても複数行が更新される可能性があります。

デフォルトでは、このヘルパーは `UPDATE ... RETURNING` を使用します。結果が `null` の場合は、行が返されなかったことを意味します。キーが存在しないか、ステータスがすでに変更されている可能性があります。Kysera 0.10.7 では、`returning: false` を指定すると最初に影響を受けた行数を確認します。更新によって変更された行がない場合、ヘルパーは読み取りを行わずに `null` を返します。変更された行がある場合は、同じキーと遷移先ステータスでその行を読み取ります。競合する `additionalUpdates` フィールドがある場合、遷移先ステータスが優先されます。これらのステートメント間に別の変更が発生する可能性があるため、返された状態と後続の操作の一貫性を保つ必要がある場合はトランザクションを使用してください。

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

以下のテーブルでは `id` に主キーを使用しています。すでに `processing` 状態にある行に対して同じ取得処理（claim）を再試行しても、条件付き更新には成功しません。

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

これはデータベースの状態遷移を保護します。決済の送信などの外部操作については、べき等キー（idempotency key）やトランザクショナルアウトボックス（transactional outbox）も併用してください。

## TableOperations {#tableoperations}

データベース操作のための低レベルインターフェースです。`createBaseRepository` の内部で使用されていますが、カスタムリポジトリの実装で直接使用することもできます。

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

**スキーマサポート:**

`options.schema` が指定された場合、すべてのクエリは Kysely の `.withSchema()` を使用して自動的にその PostgreSQL スキーマにスコープされます:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### 例: カスタムリポジトリ {#example-custom-repository}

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

### 例: スキーマを使用したマルチテナント {#example-multi-tenant-with-schema}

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

## BaseRepository インターフェース {#baserepository-interface}

すべてのリポジトリが実装するコアリポジトリインターフェースです:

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

## プラグイン統合 {#plugin-integration}

### プラグインの種類 {#plugin-types}

プラグインは次の 2 種類の機能を提供できます:

1. **クエリインターセプター** (`interceptQuery`) - 実行前にクエリを変更します
   - 例: 論理削除（soft-delete）フィルタリング、RLS ポリシー
   - Repository パターンと DAL パターンの両方で動作します
   - プラグイン対応 executor によって自動的に適用されます

2. **リポジトリ拡張** (`extendRepository`) - リポジトリにメソッドを追加します
   - 例: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Repository パターンのみで動作します
   - リポジトリ作成時に `createORM` によって適用されます

### プラグインの実行フロー {#plugin-execution-flow}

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

### Executor の利用 {#working-with-executor}

リポジトリマネージャーから基盤となる executor にアクセスできます:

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

### トランザクションでのプラグイン伝播 {#transaction-plugin-propagation}

プラグインはトランザクションを通じて自動的に伝播されます:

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

## 主キーの型 {#primary-key-types}

Kysera Repository はさまざまな主キー構成をサポートしています:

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

### 複合キーの操作 {#working-with-composite-keys}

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

行またはエンティティから主キーの値を抽出します。単一カラムキーの場合はスカラー値、複合キーの場合はオブジェクトを返します:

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

## 動的カラムの安全性 {#dynamic-column-safety}

動的なカラム名を受け取るリポジトリメソッド（`find` の条件、`orderBy` 文字列、`selectWhere` など）は、SQL に渡される前にカラム名を検証します。カスタムクエリコードで使用できるよう、このガード用 API もエクスポートされています:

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

`ColumnValidationOptions` は `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` であり、検証はデフォルトで有効で、本番環境でも有効のままにしておけるほど軽量です。単純な識別子ではない動的な `orderBy` 値（例: `'name desc'`）はデータベースに送信されずに例外をスローするため、そのような値が文字列リテラルとして扱われてしまう SQLite 特有の障害モードも防ぐことができます。

## CQRS-lite パターン {#cqrs-lite-pattern}

`orm.createContext()` と `orm.transaction()` を使用して、Repository パターン（バリデーション付きの書き込み）と DAL パターン（複雑な読み取り）を組み合わせることができます:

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

**メリット:**

- バリデーションと型安全性を備えた CRUD 操作に Repository を使用
- Kysely の柔軟性を最大限に活かした複雑なクエリに DAL を使用
- 両パターン間で共通のプラグインを共有（論理削除、RLS など）
- 一貫性を保つための単一トランザクション

## バリデーション制御 {#validation-control}

リポジトリのバリデーションは設定オプションを通じて**リポジトリ単位**で制御されます。環境変数によってファクトリで作成されたリポジトリの動作が変わることはありません:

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

- **入力バリデーション**（`create`、`update`、およびバルク操作メソッド）は、`validationStrategy: 'none'` が設定されていない限り `schemas.create` / `schemas.update` を通じて実行されます。
- **出力バリデーション**は、`validateDbResults` が `true` の場合にのみ、マッピングされた行を `schemas.entity` で再パースします。デフォルト値はリポジトリ作成時の `NODE_ENV` から決定されます（`'development'` → 有効、それ以外 → 無効）。

`KYSERA_VALIDATION_MODE` 環境変数が影響するのは、スタンドアロンヘルパーである `shouldValidate()` と `createValidator().validateConditional()` のみであり、ファクトリで作成されたリポジトリから参照されることはありません:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## データベースサポート {#database-support}

| 機能 | PostgreSQL | MySQL | SQLite |
| --- | --- | --- | --- |
| RETURNING | ネイティブ | エミュレート（insert + 再取得） | ネイティブ |
| バルクインサート | 単一クエリ | トランザクション内で行ごとに実行 | 単一クエリ |
| 複合キー | ✓ | ✓ | ✓ |
| UUID | ✓ | ✓ | ✓ |
| ページネーション | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET |

**注記:**

- 通常の MySQL リポジトリでの挿入および更新では、Kysera は主キーを使用してレコードを再取得します（自動インクリメントキーの場合は `insertId` を使用）。この動作は [Upsert ヘルパー](#upsert-helpers) や `atomicStatusTransition` には適用されません。
- MySQL のバルクインサートは自動トランザクション内で行ごとに実行され、失敗時には全体がロールバックされます。詳細は [`bulkCreate` の動作](#batch-operations) を参照してください。
- `'mssql'` は `DialectConfig` の値として受け付けられますが、リポジトリ操作には MSSQL 固有のコードパス（特に OUTPUT 句の処理）は含まれていません。
- `paginate()` と `paginateCursor()` は常に `ORDER BY` を出力し、`orderBy` が指定されていない場合はデフォルトで最初の主キーカラムを使用します。`find({ limit, offset })` はデフォルトの並び順を追加しないため、確定的なページ結果を得るには `orderBy` または `sort` を渡してください。
- 真偽値はドライバーが提供する値そのまま（例: MySQL や SQLite では `1`/`0`）で返されます。Kysera は正規化を行わないため、エンティティが `boolean` を使用する場合は `mapRow` 内で変換してください。
- すべてのデータベースで複合主キーがサポートされています。

詳細については、[ファクトリ](/ja/docs/api/repository/factory)、[バリデーション](/ja/docs/api/repository/validation)、および [型定義](/ja/docs/api/repository/types) を参照してください。
