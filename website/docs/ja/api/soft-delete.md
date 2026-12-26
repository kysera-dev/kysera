---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "ソフトデリートプラグインの API リファレンス"
slug: "/ja/docs/api/soft-delete"
locale: "ja"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Kysera 用のソフトデリートプラグイン - データベースからレコードを恒久的に削除することなく、削除済みとしてマークします。

## インストール {#installation}

```bash
npm install @kysera/soft-delete
```

## 概要 {#overview}

| 項目                  | 値                                                 |
| --------------------- | -------------------------------------------------- |
| **バンドルサイズ**    | ~4 KB (minified)                                   |
| **依存関係**          | @kysera/core                                       |
| **ピア依存関係**      | @kysera/executor, kysely >=0.29.0, zod (オプション) |

## エクスポート {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="個別エクスポート"}
`SoftDeleteOptionsSchema` および `SoftDeleteOptionsSchemaType` はパッケージルートからはエクスポート**されません**。Zod をオプショナルな依存関係に保つため、`@kysera/soft-delete/schema` からインポートしてください。
:::

## アーキテクチャ {#architecture}

ソフトデリートプラグインは **Unified Execution Layer** (`@kysera/executor`) を使用し、**Repository** パターンと **DAL** パターンの両方に対応しています:

- **プラグインインターフェース**: `@kysera/executor` の標準 `Plugin` インターフェースを実装
- **クエリインターセプション**: `interceptQuery()` フックを使用して、SELECT クエリからソフトデリート済みレコードを除外し、UPDATE/DELETE 文の対象行スコープを絞り込み
- **Repository 拡張**: `extendRepository()` フックを使用して、リポジトリにソフトデリート用メソッドを追加
- **スコープ付きオプトアウト**: クエリでソフトデリート済み行を参照する必要がある場合、executor の `withPluginMetadata()` チャネルを使用し、他のすべてのプラグインを有効なまま維持

### 動作の仕組み {#how-it-works}

1. executor は Kysely を Proxy でラップし、`.selectFrom()`、`.updateTable()`、`.deleteFrom()` の呼び出しをインターセプトします
2. クエリが構築される際、プラグインの `interceptQuery()` が呼び出されます
3. プラグインはクエリビルダーに `WHERE deleted_at IS NULL` を追加し、SELECT 結果のフィルタリングと UPDATE/DELETE の対象行スコープの絞り込みを行います
4. フィルタリングされたクエリが実行されます
5. これは **Repository パターンと DAL パターンの両方** で自動的に動作します

## softDeletePlugin {#softdeleteplugin}

ソフトデリートプラグインのインスタンスを作成します。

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

### 設定例 {#configuration-examples}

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

## Repository パターン {#repository-pattern}

`@kysera/repository` と併用すると、プラグインはリポジトリに追加メソッドを拡張します。

### Repository でのセットアップ {#setup-with-repository}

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

### SoftDeleteMethods インターフェース {#softdeletemethods-interface}

リポジトリには以下のメソッドが拡張されます:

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

`deleted_at` タイムスタンプを設定してレコードをソフトデリートします。

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**パラメータ:**

- `id` - レコードの主キー

**戻り値:** `deleted_at` が設定されたソフトデリート済みレコード

**例外:** レコードが存在しない場合は `NotFoundError`

**使用例:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

`deleted_at` タイムスタンプをクリアして、ソフトデリート済みレコードを復元します。

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**パラメータ:**

- `id` - レコードの主キー

**戻り値:** `deleted_at` が null に設定された復元済みレコード

**例外:**

- レコードが存在しない場合は `NotFoundError`
- レコードは存在するがソフトデリートされていない場合は `RecordNotDeletedError`
- 復元の途中でレコードが消失した場合（競合状態）は `SoftDeleteError`

これら 3 つのエラークラスはすべて `@kysera/core` からエクスポートされています。

**使用例:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

データベースからレコードを恒久的に削除します（ソフトデリートをバイパスします）。

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**パラメータ:**

- `id` - レコードの主キー

**使用例:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

ソフトデリート済みレコードを含めて ID でレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**パラメータ:**

- `id` - レコードの主キー

**戻り値:** レコード、または見つからない場合は `null`

**使用例:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

ソフトデリート済みのものを含めてすべてのレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**戻り値:** ソフトデリート済みを含むすべてのレコードの配列

**使用例:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

ソフトデリート済みレコードのみを検索します。

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**戻り値:** ソフトデリート済みレコードのみの配列

**使用例:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

単一のクエリで複数のレコードをソフトデリートします（バルク操作）。

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**パラメータ:**

- `ids` - 主キーの配列

**戻り値:** ソフトデリート済みレコードの配列

**注意:** 一部の ID が見つからない場合、警告がログに記録され、部分的な結果が返されます。この操作は見つからないレコードに対して例外をスローしません -- 呼び出し元は返された配列の長さを確認することで欠損レコードを検出できます。

**使用例:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

単一のクエリで複数のソフトデリート済みレコードを復元します（バルク操作）。

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**パラメータ:**

- `ids` - 主キーの配列

**戻り値:** 復元済みレコードの配列

**使用例:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

単一のクエリで複数のレコードを恒久的に削除します（バルク操作）。

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**パラメータ:**

- `ids` - 主キーの配列

**使用例:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL パターン {#dal-pattern}

このプラグインは、統合 executor レイヤーを通じて `@kysera/dal` とシームレスに連携します。

### DAL でのセットアップ {#setup-with-dal}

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

### トランザクションサポート (DAL) {#transaction-support-dal}

プラグインはトランザクションに自動的に伝播されます:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### フィルタのバイパス (DAL) {#bypassing-filters-dal}

DAL クエリにソフトデリート済み行を含めるには、`withPluginMetadata()` を使ってメタデータスコープ付きの executor を派生させます — ソフトデリートフィルタのみがオフになり、他のすべてのプラグイン（RLS、タイムスタンプなど）は有効なまま維持されます:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="この用途に getRawDb() を使用しないでください"}
`getRawDb()` はソフトデリートだけでなく**すべて**のプラグインインターセプターをバイパスします。RLS プラグインが導入されている場合、テナントフィルタリングも解除されてしまい、クロステナントのデータ漏洩につながります。スコープ付きオプトアウトには `withPluginMetadata()` を使用してください。
:::

## CQRS-lite パターン {#cqrs-lite-pattern}

共通のプラグインを使用して Repository（書き込み）と DAL（読み取り）を組み合わせます:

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

## 自動クエリフィルタリング {#automatic-query-filtering}

プラグインは SELECT クエリからソフトデリート済みレコードを自動的に除外します:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## クエリインターセプションの実装 {#query-interception-implementation}

プラグインは `@kysera/executor` の Plugin インターフェースから `interceptQuery()` を使用します:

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

**動作の仕組み:**

1. `createExecutor` が Kysely を Proxy でラップします
2. `.selectFrom()`、`.updateTable()`、または `.deleteFrom()` が呼び出されると、プラグインの `interceptQuery()` フックが起動します
3. クエリビルダーに `WHERE deleted_at IS NULL` フィルタが適用され、SELECT 結果のフィルタリングと UPDATE/DELETE の対象行スコープの絞り込みが行われます
4. 変更されたクエリが実行されます
5. **Repository パターンと DAL パターンの両方**で自動的に動作します

## メソッドオーバーライドパターン {#method-override-pattern}

**重要**: ソフトデリート自体は **Method Override** パターンを使用します — `DELETE` が暗黙的に変換されることはありません:

- ✅ **SELECT クエリ**はソフトデリート済みレコードを除外するよう自動的にフィルタリングされます
- ✅ **UPDATE/DELETE 文**は `deleted_at IS NULL` で絞り込まれます（ソフトデリート済みの行には触れられません）
- ❌ **DELETE 操作**は自動的にソフトデリートに変換されません
- ✅ `delete()` の代わりに明示的に `softDelete()` メソッドを使用してください
- ✅ ソフトデリートをバイパスして実際の DELETE を実行するには `hardDelete()` メソッドを使用してください

この設計は、シンプルさと明示性のために意図されたものです。

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## トランザクションサポート {#transaction-support}

ソフトデリート操作は ACID 特性を遵守し、トランザクション内で正しく動作します。

### Repository パターンのトランザクション {#repository-pattern-transactions}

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

### DAL パターンのトランザクション {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### カスケードソフトデリートパターン {#cascade-soft-delete-pattern}

関連エンティティに対しては、カスケードソフトデリートを手動で実装します:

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

## withPluginMetadata() - スコープ付きオプトアウト {#withpluginmetadata---scoped-opt-out}

ソフトデリート済み行にアクセスする必要がある拡張メソッド（`restore()`、`findAllWithDeleted()`、`findDeleted()` など）は、`@kysera/executor` の `withPluginMetadata()` を使用してメタデータスコープ付きの executor を派生させます。メタデータに反応するのはソフトデリートフィルタのみで、他のすべてのプラグインは有効なまま維持されます:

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

:::warning{title="なぜ getRawDb() ではないのか"}
従来の `getRawDb()` によるエスケープは**すべて**のプラグインをバイパスしていたため、RLS と組み合わせると `findAllWithDeleted()` が他テナントの行を漏洩していました。`getRawDb()` は本当にプラグイン不要な内部処理向けに引き続き利用可能ですが、スコープ付きオプトアウトには `withPluginMetadata()` を使用してください。
:::

## データベーススキーマ {#database-schema}

テーブルに `deleted_at` カラムがあることを確認してください:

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

## TypeScript 型 {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

2 番目のパラメータはベースとなるリポジトリ型です — 結果はそのメソッドと `SoftDeleteMethods<Entity>` を結合したものになります:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### データベーススキーマ型 {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### プラグイン型 {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## パフォーマンスに関する考慮事項 {#performance-considerations}

### バッチ操作 {#batch-operations}

バッチ操作は効率的な単一クエリを使用します:

| レコード数 | ループ実行時間 | バッチ実行時間 | 高速化倍率 |
| ---------- | -------------- | -------------- | ---------- |
| 10         | 200ms          | 15ms           | 13x        |
| 100        | 2000ms         | 20ms           | 100x       |
| 1000       | 20000ms        | 50ms           | 400x       |

### 部分インデックス (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### クエリパフォーマンス {#query-performance}

ソフトデリートフィルタのオーバーヘッドは最小限です:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## ベストプラクティス {#best-practices}

### 1. Nullable な deleted_at を使用する {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. カスケード削除を処理する {#2-handle-cascade-delete}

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

### 3. 古いレコードをクリーンアップする {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. 他のプラグインと組み合わせる {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. 明示的なメソッドを使用する {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## エラーハンドリング {#error-handling}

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

## 完全な使用例 {#complete-examples}

### Repository パターンの使用例 {#repository-pattern-example}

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

### DAL パターンの使用例 {#dal-pattern-example}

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

### CQRS-lite の使用例 {#cqrs-lite-example}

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

## 関連項目 {#see-also}

- [ソフトデリートプラグインガイド](/ja/docs/plugins/soft-delete)
- [@kysera/executor](/ja/docs/api/executor) - 統合実行レイヤー
- [@kysera/repository](/ja/docs/api/repository) - Repository パターン
- [@kysera/dal](/ja/docs/api/dal) - データアクセスレイヤー
- [@kysera/audit](/ja/docs/api/audit) - 監査ログ
