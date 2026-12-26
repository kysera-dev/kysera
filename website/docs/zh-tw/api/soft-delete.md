---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "軟刪除外掛 API 參考文件"
slug: "/zh-tw/docs/api/soft-delete"
locale: "zh-tw"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Kysera 的軟刪除（Soft Delete）外掛 — 將記錄標記為已刪除，而不從資料庫中永久移除。

## 安裝 {#installation}

```bash
npm install @kysera/soft-delete
```

## 概覽 {#overview}

| 指標                | 值                                              |
| --------------------- | -------------------------------------------------- |
| **套件大小**       | ~4 KB（minified）                                   |
| **相依套件**      | @kysera/core                                       |
| **同級相依套件** | @kysera/executor, kysely >=0.29.0, zod（選用） |

## 匯出項目 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="獨立匯出"}
`SoftDeleteOptionsSchema` 與 `SoftDeleteOptionsSchemaType` **不會**從套件根目錄匯出。請從 `@kysera/soft-delete/schema` 匯入 — 這可讓 Zod 維持為選用相依套件。
:::

## 架構 {#architecture}

軟刪除外掛使用**統一執行層（Unified Execution Layer）**（`@kysera/executor`），以同時支援 **Repository** 與 **DAL** 模式：

- **外掛介面**：實作來自 `@kysera/executor` 的標準 `Plugin` 介面
- **查詢攔截**：使用 `interceptQuery()` hook 從 SELECT 查詢中篩除已軟刪除的記錄，並限縮 UPDATE/DELETE 陳述式的資料列範圍
- **Repository 擴充**：使用 `extendRepository()` hook 為 Repository 新增軟刪除方法
- **範圍內選擇性停用**：當查詢必須讀取已軟刪除的資料列時，使用 executor 的 `withPluginMetadata()` 通道，同時保持其他所有外掛處於啟用狀態

### 運作原理 {#how-it-works}

1. executor 會使用 Proxy 包裝 Kysely，攔截 `.selectFrom()`、`.updateTable()` 與 `.deleteFrom()` 呼叫
2. 建置查詢時，系統會呼叫外掛的 `interceptQuery()`
3. 外掛會在查詢建置器上加入 `WHERE deleted_at IS NULL` — 藉此篩選 SELECT 結果並限縮 UPDATE/DELETE 的資料列範圍
4. 執行經過篩選的查詢
5. 此機制會自動在 **Repository 與 DAL 兩種模式**中運作

## softDeletePlugin {#softdeleteplugin}

建立軟刪除外掛執行個體。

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

### 設定範例 {#configuration-examples}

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

## Repository 模式 {#repository-pattern}

搭配 `@kysera/repository` 使用時，此外掛會為 Repository 擴充額外的方法。

### 搭配 Repository 設定 {#setup-with-repository}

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

### SoftDeleteMethods 介面 {#softdeletemethods-interface}

Repository 會擴充以下方法：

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

透過設定 `deleted_at` 時間戳記來軟刪除一筆記錄。

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**參數：**

- `id` - 記錄的主鍵

**回傳值：** 已設定 `deleted_at` 的軟刪除記錄

**擲出：** 若記錄不存在則擲出 `NotFoundError`

**範例：**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

透過清除 `deleted_at` 時間戳記來還原一筆已軟刪除的記錄。

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**參數：**

- `id` - 記錄的主鍵

**回傳值：** `deleted_at` 已設為 null 的已還原記錄

**擲出：**

- 若記錄不存在則擲出 `NotFoundError`
- 若記錄存在但未曾被軟刪除則擲出 `RecordNotDeletedError`
- 若記錄在還原過程中消失（競爭條件）則擲出 `SoftDeleteError`

這三個錯誤類別皆從 `@kysera/core` 匯出。

**範例：**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

從資料庫中永久刪除一筆記錄（略過軟刪除）。

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**參數：**

- `id` - 記錄的主鍵

**範例：**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

依 ID 尋找記錄，包含已軟刪除的記錄。

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**參數：**

- `id` - 記錄的主鍵

**回傳值：** 該筆記錄，若找不到則回傳 `null`

**範例：**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

尋找所有記錄，包含已軟刪除的記錄。

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**回傳值：** 包含已軟刪除記錄在內的所有記錄陣列

**範例：**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

僅尋找已軟刪除的記錄。

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**回傳值：** 僅包含已軟刪除記錄的陣列

**範例：**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

在單一查詢中軟刪除多筆記錄（批次操作）。

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**參數：**

- `ids` - 主鍵陣列

**回傳值：** 已軟刪除的記錄陣列

**注意：** 若部分 ID 未找到，系統會記錄警告並回傳部分結果。此操作不會因缺少記錄而擲出例外 — 呼叫端可透過檢查回傳陣列的長度來偵測是否有遺漏的記錄。

**範例：**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

在單一查詢中還原多筆已軟刪除的記錄（批次操作）。

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**參數：**

- `ids` - 主鍵陣列

**回傳值：** 已還原的記錄陣列

**範例：**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

在單一查詢中永久刪除多筆記錄（批次操作）。

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**參數：**

- `ids` - 主鍵陣列

**範例：**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL 模式 {#dal-pattern}

透過統一執行層，此外掛可與 `@kysera/dal` 無縫整合運作。

### 搭配 DAL 設定 {#setup-with-dal}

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

### 交易支援（DAL） {#transaction-support-dal}

外掛會自動傳遞至交易（transaction）中：

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### 略過篩選器（DAL） {#bypassing-filters-dal}

若要在 DAL 查詢中包含已軟刪除的資料列，請使用 `withPluginMetadata()` 衍生出帶有中繼資料範圍的 executor — 只有軟刪除篩選器會被關閉，而其他所有外掛（RLS、timestamps 等）皆會維持啟用：

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="請避免為此使用 getRawDb()"}
`getRawDb()` 會略過**所有**外掛攔截器，而不僅限於軟刪除。若安裝了 RLS 外掛，它也會移除租戶篩選 — 進而導致跨租戶資料外洩。進行範圍內選擇性停用時，請使用 `withPluginMetadata()`。
:::

## CQRS-lite 模式 {#cqrs-lite-pattern}

透過共用外掛，結合 Repository（寫入）與 DAL（讀取）：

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

## 自動查詢篩選 {#automatic-query-filtering}

此外掛會自動從 SELECT 查詢中篩除已軟刪除的記錄：

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## 查詢攔截實作 {#query-interception-implementation}

此外掛使用 `@kysera/executor` Plugin 介面中的 `interceptQuery()`：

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

**運作方式：**

1. `createExecutor` 使用 Proxy 包裝 Kysely
2. 當呼叫 `.selectFrom()`、`.updateTable()` 或 `.deleteFrom()` 時，會觸發外掛的 `interceptQuery()` hook
3. 將 `WHERE deleted_at IS NULL` 篩選條件套用至查詢建置器 — 篩選 SELECT 結果並限縮 UPDATE/DELETE 的資料列範圍
4. 執行修改後的查詢
5. 會自動在 **Repository 與 DAL 兩種模式**中運作

## 方法覆寫模式 {#method-override-pattern}

**重要**：軟刪除本身採用**方法覆寫（Method Override）**模式 — `DELETE` 永遠不會被悄悄轉換：

- ✅ **SELECT 查詢**會自動篩選以排除已軟刪除的記錄
- ✅ **UPDATE/DELETE 陳述式**會加上 `deleted_at IS NULL` 限縮範圍（已軟刪除的資料列不可被異動）
- ❌ **DELETE 操作**不會自動轉換為軟刪除
- ✅ 請明確使用 `softDelete()` 方法，而非 `delete()`
- ✅ 使用 `hardDelete()` 方法來略過軟刪除並執行真正的 DELETE

此設計是刻意為之，以保持簡潔性與明確性。

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## 交易支援 {#transaction-support}

軟刪除操作遵循 ACID 特性，並能與交易正確搭配運作。

### Repository 模式交易 {#repository-pattern-transactions}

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

### DAL 模式交易 {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### 串聯軟刪除模式 {#cascade-soft-delete-pattern}

針對關聯實體，請手動實作串聯軟刪除：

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

## withPluginMetadata() - 範圍內選擇性停用 {#withpluginmetadata---scoped-opt-out}

必須存取已軟刪除資料列的擴充方法（`restore()`、`findAllWithDeleted()`、`findDeleted()` 等），會使用來自 `@kysera/executor` 的 `withPluginMetadata()` 衍生出帶有中繼資料範圍的 executor。只有軟刪除篩選器會對該中繼資料做出反應；其他所有外掛皆維持啟用狀態：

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

:::warning{title="為何不使用 getRawDb()？"}
先前的 `getRawDb()` 跳脫機制會略過**所有**外掛 — 當與 RLS 搭配使用時，`findAllWithDeleted()` 會洩漏其他租戶的資料列。`getRawDb()` 仍保留給真正需要無外掛的內部邏輯使用，但範圍內選擇性停用應使用 `withPluginMetadata()`。
:::

## 資料庫結構描述 {#database-schema}

請確保您的資料表具有 `deleted_at` 欄位：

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

## TypeScript 型別 {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

第二個參數是您的基礎 Repository 型別 — 結果會將其方法與 `SoftDeleteMethods<Entity>` 結合：

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### 資料庫結構描述型別 {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### 外掛型別 {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## 效能考量 {#performance-considerations}

### 批次操作 {#batch-operations}

批次操作使用高效率的單一查詢：

| 記錄數 | 迴圈耗時 | 批次耗時 | 加速倍數 |
| ------- | --------- | ---------- | ------- |
| 10      | 200ms     | 15ms       | 13x     |
| 100     | 2000ms    | 20ms       | 100x    |
| 1000    | 20000ms   | 50ms       | 400x    |

### 部分索引（PostgreSQL） {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### 查詢效能 {#query-performance}

軟刪除篩選器僅增加極小的額外開銷：

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## 最佳實踐 {#best-practices}

### 1. 使用可為 Null 的 deleted_at {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. 處理串聯刪除 {#2-handle-cascade-delete}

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

### 3. 清理舊記錄 {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. 搭配其他外掛使用 {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. 使用明確的方法 {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## 錯誤處理 {#error-handling}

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

## 完整範例 {#complete-examples}

### Repository 模式範例 {#repository-pattern-example}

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

### DAL 模式範例 {#dal-pattern-example}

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

### CQRS-lite 範例 {#cqrs-lite-example}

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

## 延伸閱讀 {#see-also}

- [軟刪除外掛指南](/zh-tw/docs/plugins/soft-delete)
- [@kysera/executor](/zh-tw/docs/api/executor) - 統一執行層
- [@kysera/repository](/zh-tw/docs/api/repository) - Repository 模式
- [@kysera/dal](/zh-tw/docs/api/dal) - 資料存取層
- [@kysera/audit](/zh-tw/docs/api/audit) - 稽核日誌
