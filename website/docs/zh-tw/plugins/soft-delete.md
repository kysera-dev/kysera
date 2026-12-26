---
title: "軟刪除"
description: "Kysera 的軟刪除外掛"
slug: "/zh-tw/docs/plugins/soft-delete"
locale: "zh-tw"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# 軟刪除外掛 {#soft-delete-plugin}

將記錄標記為已刪除，而不從資料庫中永久移除。透過統一的 `@kysera/executor` 層，軟刪除過濾可自動在 **Repository** 與 **DAL** 兩種模式中運作。

## 安裝 {#installation}

```bash
npm install @kysera/soft-delete
```

## 快速開始 {#quick-start}

### Repository 模式 {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### DAL 模式 {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## 設定 {#configuration}

所有選項皆為選用，並提供合理的預設值：

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### 設定範例 {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Repository 擴充 {#repository-extensions}

此外掛會為使用 `@kysera/repository` 建立的 Repository 新增以下方法：

### 單筆記錄操作 {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| 方法                  | 說明                                                         | 回傳值              | 拋出錯誤                                                |
| --------------------- | ------------------------------------------------------------ | ------------------- | ------------------------------------------------------- |
| `softDelete(id)`      | 將 deleted_at 設為目前時間（由用戶端產生、依方言格式化的時間戳記，而非 SQL `CURRENT_TIMESTAMP`） | 軟刪除的記錄        | 若記錄不存在則拋出 `NotFoundError`                      |
| `restore(id)`         | 將 deleted_at 設為 NULL                                      | 還原後的記錄        | 若找不到記錄則拋出 `NotFoundError`，若尚未刪除則拋出 `RecordNotDeletedError` |
| `hardDelete(id)`      | 永久刪除記錄（真正的 DELETE）                                | void                | 無                                                      |
| `findWithDeleted(id)` | 依 ID 查詢，包含已軟刪除的記錄                               | 記錄或 null         | 無                                                      |

### 批次操作 {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| 方法                  | 說明                 | 回傳值                 | 拋出錯誤                                             |
| --------------------- | -------------------- | ---------------------- | ---------------------------------------------------- |
| `softDeleteMany(ids)` | 軟刪除多筆記錄       | 軟刪除的記錄陣列       | 若有任一記錄找不到則發出警告（回傳部分結果）         |
| `restoreMany(ids)`    | 還原多筆記錄         | 還原後的記錄陣列       | 無                                                   |
| `hardDeleteMany(ids)` | 永久刪除多筆記錄     | void                   | 無                                                   |

### 查詢方法 {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| 方法                   | 說明                                         | 回傳值               |
| ---------------------- | -------------------------------------------- | -------------------- |
| `findAll()`            | 僅回傳作用中的記錄（自動過濾）               | 未刪除的記錄陣列     |
| `findById(id)`         | 僅在未刪除時回傳（自動過濾）                 | 記錄或 null          |
| `findAllWithDeleted()` | 回傳所有記錄，包含已軟刪除的記錄             | 所有記錄的陣列       |
| `findDeleted()`        | 僅回傳已軟刪除的記錄                         | 已刪除的記錄陣列     |

## 自動查詢過濾 {#automatic-query-filtering}

SELECT 查詢在 Repository 與 DAL 兩種模式中都會自動排除已軟刪除的記錄：

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### 運作方式 {#how-it-works}

此外掛使用來自 `@kysera/executor` 的查詢攔截機制：

1. `createORM` 或 `createExecutor` 會以具備外掛感知能力的 executor 包裝 Kysely
2. executor 使用 Proxy 攔截 `.selectFrom()`、`.updateTable()` 和 `.deleteFrom()` 呼叫
3. 建構查詢時，會為每個外掛呼叫 `interceptQuery()`
4. 軟刪除外掛會將 `WHERE deleted_at IS NULL` 加入查詢建構器——過濾 SELECT 結果並縮小 UPDATE/DELETE 的資料列範圍
5. 執行過濾後的查詢

**這在 Repository 與 DAL 兩種模式中皆會自動運作。**

別名參照也能正確處理：對於 `selectFrom('users as u')`，外掛會接收基礎名稱 `users`（因此 `tables`/`excludeTables` 白名單會持續比對），並以別名限定過濾條件（`WHERE u.deleted_at IS NULL`）。陣列交叉連接形式（`selectFrom(['users as u', 'posts'])`）會為每個符合的資料表項目套用一次過濾。

通用資料表運算式（CTE）也同樣能處理：executor 會註冊傳入 `with()` / `withRecursive()` 的字串名稱，因此 CTE 名稱絕不會被誤認為軟刪除資料表——在 CTE 上執行 `selectFrom('active_users')` 不會加上過濾條件。而 CTE *主體* 仍會透過 executor 建構並正常進行過濾。

### 過濾行為 {#filtering-behavior}

| 查詢類型 | 是否過濾？ | 說明                                                                           |
| -------- | ---------- | ------------------------------------------------------------------------------ |
| SELECT   | ✅ 是      | 自動加上 `WHERE deleted_at IS NULL`                                            |
| INSERT   | ❌ 否      | 插入操作不受影響                                                               |
| UPDATE   | ✅ 是      | 以 `deleted_at IS NULL` 縮小範圍——已軟刪除的資料列無法被修改                   |
| DELETE   | ✅ 是      | 以 `deleted_at IS NULL` 縮小範圍；不會轉換為軟刪除——請使用 `softDelete()`      |

**重要**：DELETE 陳述式會縮小範圍至作用中的資料列，但不會自動轉換為軟刪除。這是為了簡潔性與明確性所做的設計。請使用 `softDelete()` 方法來執行軟刪除。

## 使用範例 {#usage-examples}

### Repository 模式範例 {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### DAL 模式範例 {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### 混合模式（CQRS-lite） {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## 資料庫結構描述 {#database-schema}

請確保您的資料表包含 deleted_at 欄位：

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

## 交易支援 {#transaction-support}

進行變更前，請使用 `withTransaction(trx)` 將 Repository 繫結至交易。僅呼叫 `orm.createRepository` 仍會將 Repository 繫結至外部 executor。

### Repository 模式 {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### DAL 模式 {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### 級聯軟刪除 {#cascade-soft-delete}

對於關聯實體，請手動實作級聯軟刪除：

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**外掛會自動傳遞至交易**，因此軟刪除過濾在兩種模式中皆能正確運作。

## 單次查詢覆寫 {#per-query-override}

您可以透過衍生一個具中繼資料範圍的 executor，讓特定查詢退出軟刪除過濾，同時不影響任何其他外掛。

### 使用 withPluginMetadata（推薦） {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

中繼資料通道具有範圍限制：只有明確讀取該鍵值的外掛才會做出反應。軟刪除外掛會在 `metadata.includeDeleted === true` 時略過其過濾；而安全性外掛（例如 RLS）會刻意忽略此通道，因此此退出機制不會擴大租戶的可見範圍。

### 為什麼不使用 getRawDb？ {#why-not-getrawdb}

`getRawDb()` 會回傳原始的 Kysely 執行個體，並略過**所有**外掛攔截器——而不僅僅是軟刪除。若已安裝 RLS 外掛，這會讓看似無害的「包含已刪除資料列」查詢變成跨租戶資料外洩。請將 `getRawDb()` 保留給真正不需要外掛的內部邏輯，並使用 `withPluginMetadata` 進行局部範圍的退出控制。

## 最佳實踐 {#best-practices}

### 1. Schema 設計 {#1-schema-design}

請一律使用可為 null 的 `deleted_at` 欄位：

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. 資料庫索引 {#2-database-indexes}

為作用中的記錄建立部分索引（PostgreSQL）：

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

對於 MySQL 與 SQLite，請使用一般索引：

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. 定期清理 {#3-periodic-cleanup}

永久刪除舊的軟刪除記錄以防止資料表膨脹：

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. 級聯操作 {#4-cascade-operations}

為關聯實體實作級聯軟刪除：

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. 唯一條件約束 {#5-unique-constraints}

若要強制每個 email 僅能有一筆作用中資料列，請在經過審查的遷移中移除 `email` 上任何無條件的唯一條件約束。`UNIQUE (email, deleted_at)` 仍允許多筆作用中資料列，因為 `deleted_at` 可為 null。在還原已刪除的記錄前，請先處理與較新作用中資料列之間可能發生的衝突。

PostgreSQL 與 SQLite 支援部分唯一索引。

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

對於 MySQL，請對僅在已刪除資料列為 `NULL` 的產生值建立索引。請確保其長度與定序（collation）與來源 email 欄位一致。此範例假設作用中的資料列皆具有非 null 的 email。

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Schema 驗證（選用） {#schema-validation-optional}

軟刪除外掛選擇性支援使用 Zod 進行設定的 Schema 驗證：

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
主要的 `@kysera/soft-delete` 套件無須安裝 Zod 即可運作。僅在需要執行期驗證時，才需從 `/schema` 匯入。
:::

## 架構 {#architecture}

軟刪除外掛使用統一的 `@kysera/executor` 層：

### 外掛介面 {#plugin-interface}

此外掛實作了來自 `@kysera/executor` 的標準 `Plugin` 介面：

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### 運作方式 {#how-it-works-1}

1. **查詢攔截**：`interceptQuery()` hook 會將 `WHERE deleted_at IS NULL` 加入 SELECT 查詢，並縮小 UPDATE/DELETE 陳述式的資料列範圍
2. **Repository 擴充**：`extendRepository()` hook 會新增軟刪除方法（softDelete、restore 等）
3. **局部範圍退出機制**：必須存取已軟刪除資料列的擴充方法（`restore()`、`findDeleted()` 等）會在內部使用 `withPluginMetadata` 通道，而非略過所有外掛
4. **跨模式支援**：同時支援 Repository 與 DAL 模式

此外，`restore()` 的存在性探測會透過 `@kysera/core` 的單次操作資料列快取（v0.10+）進行讀取：當稽核（audit）外掛包裝同一呼叫時，其舊值擷取具有相同的可見性，探測步驟會重複使用該次 SELECT，而不會發出第二次查詢。當此外掛單獨執行時，行為維持不變。

在 PostgreSQL 與 SQLite 上，`softDelete()` 會將更新後的回讀折疊為單一 `UPDATE ... RETURNING` 陳述式（v0.10+）；MySQL 與 MSSQL 則維持兩段式 UPDATE + SELECT 路徑。所有方言上的結果與錯誤皆完全相同。

### 方法覆寫模式 {#method-override-pattern}

**重要**：軟刪除本身採用**方法覆寫（Method Override）**模式——`DELETE` 絕不會被暗中轉換：

| 操作               | 行為                                                           |
| ------------------ | -------------------------------------------------------------- |
| ✅ SELECT 查詢     | 自動過濾（`WHERE deleted_at IS NULL`）                         |
| ✅ UPDATE 陳述式   | 以 `deleted_at IS NULL` 縮小範圍——已軟刪除的資料列無法被修改   |
| ✅ DELETE 陳述式   | 以 `deleted_at IS NULL` 縮小範圍；不會轉換為軟刪除             |
| ✅ Repository 方法 | 擴充提供 `softDelete()`、`restore()` 等方法                    |
| ✅ 永久刪除        | 使用 `hardDelete()` 方法執行真正的 DELETE                      |

**此設計是有意為之，旨在保持簡潔與明確。**使用者必須明確呼叫 `softDelete()` 而非 `delete()` 來執行軟刪除。

### 效能特性 {#performance-characteristics}

- **SELECT 額外開銷**：極低（僅增加一個 WHERE 子句）
- **批次操作**：以單一查詢處理多筆記錄
- **索引支援**：建議使用部分索引（PostgreSQL）
- **交易支援**：完全符合 ACID 規範
## 延伸閱讀 {#see-also}

- [外掛概覽](/zh-tw/docs/plugins/overview)
- [外掛編寫指南](/zh-tw/docs/plugins/authoring-guide)
- [@kysera/soft-delete API 參考文件](/zh-tw/docs/api/soft-delete)
- [@kysera/executor API 參考文件](/zh-tw/docs/api/executor)
- [@kysera/dal API 參考文件](/zh-tw/docs/api/dal)
