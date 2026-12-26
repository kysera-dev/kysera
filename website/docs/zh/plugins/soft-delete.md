---
title: "软删除"
description: "Kysera 的软删除插件"
slug: "/zh/docs/plugins/soft-delete"
locale: "zh"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# 软删除插件 {#soft-delete-plugin}

将记录标记为已删除，而无需将其从数据库中永久移除。通过统一的 `@kysera/executor` 层，软删除过滤可同时自动适用于 **Repository** 和 **DAL** 模式。

## 安装 {#installation}

```bash
npm install @kysera/soft-delete
```

## 快速开始 {#quick-start}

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

## 配置 {#configuration}

所有选项均为可选，并配有合理的默认值：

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

### 配置示例 {#configuration-examples}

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

## Repository 扩展 {#repository-extensions}

该插件会为使用 `@kysera/repository` 创建的 Repository 添加以下方法：

### 单条记录操作 {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| 方法 | 说明 | 返回值 | 抛出异常 |
| --- | --- | --- | --- |
| `softDelete(id)` | 将 deleted_at 设置为当前时间（由客户端生成、符合方言格式的时间戳——而非 SQL `CURRENT_TIMESTAMP`） | 被软删除的记录 | 如果记录不存在则抛出 `NotFoundError` |
| `restore(id)` | 将 deleted_at 设置为 NULL | 已恢复的记录 | 如果未找到则抛出 `NotFoundError`，如果未被删除则抛出 `RecordNotDeletedError` |
| `hardDelete(id)` | 永久删除记录（真正的 DELETE） | void | 无 |
| `findWithDeleted(id)` | 按 ID 查找，包括已软删除的记录 | 记录或 null | 无 |

### 批量操作 {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| 方法 | 说明 | 返回值 | 抛出异常 |
| --- | --- | --- | --- |
| `softDeleteMany(ids)` | 软删除多条记录 | 被软删除的记录数组 | 如果有任意记录未找到则发出警告（返回部分结果） |
| `restoreMany(ids)` | 恢复多条记录 | 已恢复的记录数组 | 无 |
| `hardDeleteMany(ids)` | 永久删除多条记录 | void | 无 |

### 查询方法 {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| 方法 | 说明 | 返回值 |
| --- | --- | --- |
| `findAll()` | 仅返回活跃记录（自动过滤） | 未删除记录的数组 |
| `findById(id)` | 仅在未删除时返回（自动过滤） | 记录或 null |
| `findAllWithDeleted()` | 返回所有记录，包括已软删除的记录 | 所有记录的数组 |
| `findDeleted()` | 仅返回已软删除的记录 | 已删除记录的数组 |

## 自动查询过滤 {#automatic-query-filtering}

在 Repository 和 DAL 模式下，SELECT 查询都会自动排除已软删除的记录：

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

### 工作原理 {#how-it-works}

该插件使用了 `@kysera/executor` 提供的查询拦截功能：

1. `createORM` 或 `createExecutor` 使用支持插件的执行器包装 Kysely
2. 执行器使用 Proxy 拦截 `.selectFrom()`、`.updateTable()` 和 `.deleteFrom()` 调用
3. 构建查询时，会为每个插件调用 `interceptQuery()`
4. 软删除插件向查询构建器添加 `WHERE deleted_at IS NULL`——过滤 SELECT 结果并缩小 UPDATE/DELETE 的行作用域
5. 执行经过过滤的查询

**这在 Repository 和 DAL 模式下均会自动生效。**

别名引用也会被正确处理：对于 `selectFrom('users as u')`，插件会接收基础表名 `users`（因此 `tables`/`excludeTables` 列表仍可正常匹配），并使用别名来限定过滤条件（`WHERE u.deleted_at IS NULL`）。数组交叉连接形式（`selectFrom(['users as u', 'posts'])`）会对每个匹配的表条目分别应用一次过滤条件。

公用表表达式（CTE）同样会被妥善处理：执行器会注册传递给 `with()` / `withRecursive()` 的字符串名称，因此绝不会将 CTE 名称误认为软删除表——对 CTE 调用 `selectFrom('active_users')` 不会添加过滤条件。而 CTE *主体*仍然通过执行器构建，并会正常受到过滤。

### 过滤行为 {#filtering-behavior}

| 查询类型 | 是否过滤？ | 说明 |
| --- | --- | --- |
| SELECT | ✅ 是 | 自动添加 `WHERE deleted_at IS NULL` |
| INSERT | ❌ 否 | 插入操作不受影响 |
| UPDATE | ✅ 是 | 使用 `deleted_at IS NULL` 缩小范围——无法修改已软删除的行 |
| DELETE | ✅ 是 | 使用 `deleted_at IS NULL` 缩小范围；不会转换为软删除——请使用 `softDelete()` |

**重要提示**：DELETE 语句的范围会被缩小至活跃行，但不会自动转换为软删除。这是为了保持简洁性和显式语义而有意设计的。请使用 `softDelete()` 方法执行软删除。

## 使用示例 {#usage-examples}

### Repository 模式示例 {#repository-pattern-examples}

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

### DAL 模式示例 {#dal-pattern-examples}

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

### 组合模式（轻量级 CQRS） {#combined-pattern-cqrs-lite}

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

## 数据库 Schema {#database-schema}

请确保你的表包含 deleted_at 列：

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

## 事务支持 {#transaction-support}

在进行更改之前，请使用 `withTransaction(trx)` 将 Repository 绑定到事务。仅调用 `orm.createRepository` 仍会将 Repository 绑定到外层执行器。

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

### 级联软删除 {#cascade-soft-delete}

对于关联实体，请手动实现级联软删除：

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

**插件会自动传播到事务中**，因此软删除过滤在两种模式下都能正常工作。

## 单次查询覆盖 {#per-query-override}

你可以通过派生一个带元数据作用域的执行器，使特定查询跳过软删除过滤，同时不禁用任何其他插件。

### 使用 withPluginMetadata（推荐） {#using-withpluginmetadata-recommended}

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

元数据通道是有作用域限制的：只有显式读取某个键的插件才会对其做出响应。当 `metadata.includeDeleted === true` 时，软删除插件会跳过其过滤条件；而诸如 RLS 等安全插件会刻意忽略此通道，因此该跳过操作不会扩大租户的可见性范围。

### 为什么不使用 getRawDb？ {#why-not-getrawdb}

`getRawDb()` 会返回原始的 Kysely 实例，并绕过**所有**插件拦截器——而不仅仅是软删除插件。如果安装了 RLS 插件，这会将一个无害的“包含已删除行”查询变成跨租户数据泄露。请将 `getRawDb()` 保留给真正不需要插件的内部逻辑，并使用 `withPluginMetadata` 进行有作用域限制的跳过操作。

## 最佳实践 {#best-practices}

### 1. Schema 设计 {#1-schema-design}

始终使用可为空的 `deleted_at` 列：

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. 数据库索引 {#2-database-indexes}

为活跃记录创建部分索引（PostgreSQL）：

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

对于 MySQL 和 SQLite，请使用普通索引：

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. 定期清理 {#3-periodic-cleanup}

对较早的已软删除记录执行硬删除，以防止表膨胀：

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

### 4. 级联操作 {#4-cascade-operations}

为关联实体实现级联软删除：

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

### 5. 唯一约束 {#5-unique-constraints}

要强制每个邮箱仅对应一条活跃记录，请在经过评审的迁移中移除 `email` 上的任何无条件唯一约束。`UNIQUE (email, deleted_at)` 允许存在多条活跃记录，因为 `deleted_at` 是可为空的。在恢复已删除记录之前，请处理其与较新活跃行之间可能存在的冲突。

PostgreSQL 和 SQLite 支持部分唯一索引。

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

对于 MySQL，可以为仅在已删除行上为 `NULL` 的生成值建立索引。请确保与源邮箱列的长度和排序规则相匹配。此示例假设活跃行的邮箱不为 null。

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Schema 验证（可选） {#schema-validation-optional}

软删除插件可选支持使用 Zod Schema 对配置进行验证：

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
主包 `@kysera/soft-delete` 在未安装 Zod 的情况下即可正常工作。仅当你需要运行时验证时，才从 `/schema` 导入。
:::

## 架构 {#architecture}

软删除插件基于统一的 `@kysera/executor` 层构建：

### 插件接口 {#plugin-interface}

该插件实现了来自 `@kysera/executor` 的标准 `Plugin` 接口：

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### 工作原理 {#how-it-works-1}

1. **查询拦截**：`interceptQuery()` 钩子会向 SELECT 查询添加 `WHERE deleted_at IS NULL`，并缩小 UPDATE/DELETE 语句的行作用域
2. **Repository 扩展**：`extendRepository()` 钩子会添加软删除相关方法（softDelete、restore 等）
3. **作用域跳过机制**：必须访问已软删除行的方法（`restore()`、`findDeleted()` 等）会在内部使用 `withPluginMetadata` 通道，而不是绕过所有插件
4. **跨模式支持**：同时适用于 Repository 和 DAL 模式

此外，`restore()` 的存在性探测还会通过 `@kysera/core` 的单次操作行缓存（v0.10+）进行读取：当审计插件包装同一次调用时，其旧值获取具有完全相同的可见性，因此该探测会复用该 SELECT 查询，而不会发出第二次查询。插件单独运行时行为保持不变。

在 PostgreSQL 和 SQLite 上，`softDelete()` 会将其更新后的回读操作合并为单个 `UPDATE ... RETURNING` 语句（v0.10+）；MySQL 和 MSSQL 则保留两步式的 UPDATE + SELECT 路径。所有方言上的返回结果和错误完全一致。

### 方法覆盖模式 {#method-override-pattern}

**重要提示**：软删除本身采用**方法覆盖**模式——绝不会静默转换 `DELETE` 语句：

| 操作 | 行为 |
| --- | --- |
| ✅ SELECT 查询 | 自动过滤（`WHERE deleted_at IS NULL`） |
| ✅ UPDATE 语句 | 使用 `deleted_at IS NULL` 缩小范围——无法修改已软删除的行 |
| ✅ DELETE 语句 | 使用 `deleted_at IS NULL` 缩小范围；不会转换为软删除 |
| ✅ Repository 方法 | 通过 `softDelete()`、`restore()` 等方法进行扩展 |
| ✅ 硬删除 | 使用 `hardDelete()` 方法执行真正的 DELETE |

**这种设计是为了保持简洁性和显式语义而有意为之。** 用户必须显式调用 `softDelete()` 而非 `delete()` 来执行软删除。

### 性能特征 {#performance-characteristics}

- **SELECT 开销**：极小（仅添加一个 WHERE 子句）
- **批量操作**：单次查询处理多条记录
- **索引支持**：建议使用部分索引（PostgreSQL）
- **事务支持**：完全符合 ACID 规范
## 另请参阅 {#see-also}

- [插件概览](/zh/docs/plugins/overview)
- [插件编写指南](/zh/docs/plugins/authoring-guide)
- [@kysera/soft-delete API 参考](/zh/docs/api/soft-delete)
- [@kysera/executor API 参考](/zh/docs/api/executor)
- [@kysera/dal API 参考](/zh/docs/api/dal)
