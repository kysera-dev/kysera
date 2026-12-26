---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "软删除插件 API 参考"
slug: "/zh/docs/api/soft-delete"
locale: "zh"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Kysera 的软删除插件 —— 将记录标记为已删除，而无需将其从数据库中永久移除。

## 安装 {#installation}

```bash
npm install @kysera/soft-delete
```

## 概述 {#overview}

| 指标 | 值 |
| --- | --- |
| **Bundle 大小** | ~4 KB（压缩后） |
| **依赖项** | @kysera/core |
| **对等依赖项** | @kysera/executor, kysely >=0.29.0, zod（可选） |

## 导出 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="独立导出"}
`SoftDeleteOptionsSchema` 和 `SoftDeleteOptionsSchemaType` **不会**从包根路径导出。请从 `@kysera/soft-delete/schema` 导入它们 —— 这使得 Zod 保持为可选依赖项。
:::

## 架构 {#architecture}

软删除插件使用**统一执行层**（`@kysera/executor`）来同时支持 **Repository** 和 **DAL** 模式：

- **插件接口**：实现 `@kysera/executor` 中的标准 `Plugin` 接口
- **查询拦截**：使用 `interceptQuery()` 钩子从 SELECT 查询中过滤掉软删除记录，并收窄 UPDATE/DELETE 语句的行作用域
- **Repository 扩展**：使用 `extendRepository()` 钩子向 Repository 添加软删除方法
- **作用域选择性退出**：当查询必须查看软删除行时，使用 executor 提供的 `withPluginMetadata()` 通道，同时保持所有其他插件处于激活状态

### 工作原理 {#how-it-works}

1. 执行器使用 Proxy 包装 Kysely，拦截 `.selectFrom()`、`.updateTable()` 和 `.deleteFrom()` 调用
2. 构建查询时，会调用插件的 `interceptQuery()`
3. 插件向查询构建器添加 `WHERE deleted_at IS NULL` —— 过滤 SELECT 结果并收窄 UPDATE/DELETE 的行作用域
4. 执行过滤后的查询
5. 该机制在 **Repository 和 DAL 两种模式**下均可自动工作

## softDeletePlugin {#softdeleteplugin}

创建一个软删除插件实例。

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

### 配置示例 {#configuration-examples}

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

与 `@kysera/repository` 配合使用时，该插件会为 Repository 扩展额外的方法。

### 在 Repository 中配置 {#setup-with-repository}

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

### SoftDeleteMethods 接口 {#softdeletemethods-interface}

Repository 会扩展以下方法：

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

通过设置 `deleted_at` 时间戳来软删除一条记录。

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**参数：**

- `id` - 记录的主键

**返回值：** 已设置 `deleted_at` 的软删除记录

**抛出：** 如果记录不存在，则抛出 `NotFoundError`

**示例：**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

通过清除 `deleted_at` 时间戳来恢复一条软删除记录。

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**参数：**

- `id` - 记录的主键

**返回值：** `deleted_at` 已设为 null 的恢复后记录

**抛出：**

- `NotFoundError`：如果记录不存在
- `RecordNotDeletedError`：如果记录存在但未被软删除
- `SoftDeleteError`：如果记录在恢复过程中消失（竞态条件）

这三个错误类均从 `@kysera/core` 导出。

**示例：**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

从数据库中永久删除一条记录（绕过软删除）。

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**参数：**

- `id` - 记录的主键

**示例：**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

按 ID 查找记录（包含软删除的记录）。

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**参数：**

- `id` - 记录的主键

**返回值：** 找到的记录，如果未找到则返回 `null`

**示例：**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

查找所有记录（包含软删除的记录）。

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**返回值：** 包含软删除记录在内的所有记录数组

**示例：**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

仅查找已被软删除的记录。

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**返回值：** 仅包含软删除记录的数组

**示例：**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

在单次查询中软删除多条记录（批量操作）。

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**参数：**

- `ids` - 主键数组

**返回值：** 已软删除的记录数组

**注意：** 如果部分 ID 未找到，系统会记录一条警告并返回部分结果。该操作不会因缺少记录而抛出异常 —— 调用方可以通过检查返回数组的长度来检测是否有缺失的记录。

**示例：**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

在单次查询中恢复多条软删除记录（批量操作）。

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**参数：**

- `ids` - 主键数组

**返回值：** 已恢复的记录数组

**示例：**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

在单次查询中永久删除多条记录（批量操作）。

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**参数：**

- `ids` - 主键数组

**示例：**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL 模式 {#dal-pattern}

该插件通过统一执行器层与 `@kysera/dal` 无缝协作。

### 在 DAL 中配置 {#setup-with-dal}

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

### 事务支持（DAL） {#transaction-support-dal}

插件会自动传播到事务中：

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### 绕过过滤器（DAL） {#bypassing-filters-dal}

要在 DAL 查询中包含软删除行，请使用 `withPluginMetadata()` 派生一个带元数据作用域的执行器 —— 此时仅关闭软删除过滤器，而所有其他插件（RLS、时间戳等）仍保持激活状态：

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="避免为此使用 getRawDb()"}
`getRawDb()` 会绕过**所有**插件拦截器，而不仅仅是软删除。当安装了 RLS 插件时，它还会移除租户过滤 —— 从而导致跨租户数据泄漏。请使用 `withPluginMetadata()` 来实现作用域选择性退出。
:::

## CQRS-lite 模式 {#cqrs-lite-pattern}

使用共享插件将 Repository（写入）与 DAL（读取）结合起来：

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

## 自动查询过滤 {#automatic-query-filtering}

该插件会自动从 SELECT 查询中过滤掉软删除记录：

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## 查询拦截实现 {#query-interception-implementation}

该插件使用 `@kysera/executor` 插件接口中的 `interceptQuery()`：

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

**工作原理：**

1. `createExecutor` 使用 Proxy 包装 Kysely
2. 当调用 `.selectFrom()`、`.updateTable()` 或 `.deleteFrom()` 时，会调用插件的 `interceptQuery()` 钩子
3. 过滤器 `WHERE deleted_at IS NULL` 会被应用到查询构建器 —— 过滤 SELECT 结果并收窄 UPDATE/DELETE 的行作用域
4. 执行修改后的查询
5. 在 **Repository 和 DAL 两种模式**下均可自动工作

## 方法重写模式 {#method-override-pattern}

**重要提示**：软删除本身采用**方法重写（Method Override）**模式 —— `DELETE` 永远不会被静默转换：

- ✅ **SELECT 查询**会自动过滤以排除软删除记录
- ✅ **UPDATE/DELETE 语句**会被 `deleted_at IS NULL` 收窄作用域（软删除的行不可触碰）
- ❌ **DELETE 操作**不会自动转换为软删除
- ✅ 请显式使用 `softDelete()` 方法替代 `delete()`
- ✅ 使用 `hardDelete()` 方法绕过软删除并执行真正的 DELETE

这种设计是有意为之，旨在保证简洁性与显式性。

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## 事务支持 {#transaction-support}

软删除操作遵循 ACID 特性，并能与事务正确配合使用。

### Repository 模式事务 {#repository-pattern-transactions}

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

### DAL 模式事务 {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### 级联软删除模式 {#cascade-soft-delete-pattern}

对于关联实体，请手动实现级联软删除：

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

## withPluginMetadata() - 作用域选择性退出 {#withpluginmetadata---scoped-opt-out}

必须访问软删除行的扩展方法（`restore()`、`findAllWithDeleted()`、`findDeleted()` 等）会通过 `@kysera/executor` 中的 `withPluginMetadata()` 派生一个带元数据作用域的执行器。只有软删除过滤器会响应该元数据；所有其他插件仍保持激活状态：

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

:::warning{title="为什么不使用 getRawDb()？"}
之前的 `getRawDb()` 逃生通道会绕过**所有**插件 —— 与 RLS 结合使用时，`findAllWithDeleted()` 会泄漏其他租户的数据行。`getRawDb()` 仍可用于真正无需插件的内部操作，但作用域选择性退出应使用 `withPluginMetadata()`。
:::

## 数据库表结构 {#database-schema}

确保你的表包含 `deleted_at` 列：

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

## TypeScript 类型 {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

第二个参数是你的基础 Repository 类型 —— 结果会将其方法与 `SoftDeleteMethods<Entity>` 合并：

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### 数据库表结构类型 {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### 插件类型 {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## 性能考量 {#performance-considerations}

### 批量操作 {#batch-operations}

批量操作使用高效的单次查询：

| 记录数 | 循环耗时 | 批量耗时 | 加速比 |
| ------ | -------- | -------- | ------ |
| 10 | 200ms | 15ms | 13x |
| 100 | 2000ms | 20ms | 100x |
| 1000 | 20000ms | 50ms | 400x |

### 部分索引（PostgreSQL） {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### 查询性能 {#query-performance}

软删除过滤器带来的开销极小：

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## 最佳实践 {#best-practices}

### 1. 使用可为空的 deleted_at {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. 处理级联删除 {#2-handle-cascade-delete}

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

### 3. 清理旧记录 {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. 与其他插件组合使用 {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. 使用显式方法 {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## 错误处理 {#error-handling}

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

## 完整示例 {#complete-examples}

### Repository 模式示例 {#repository-pattern-example}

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

### DAL 模式示例 {#dal-pattern-example}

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

### CQRS-lite 示例 {#cqrs-lite-example}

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

## 另请参阅 {#see-also}

- [软删除插件指南](/zh/docs/plugins/soft-delete)
- [@kysera/executor](/zh/docs/api/executor) - 统一执行层
- [@kysera/repository](/zh/docs/api/repository) - Repository 模式
- [@kysera/dal](/zh/docs/api/dal) - 数据访问层
- [@kysera/audit](/zh/docs/api/audit) - 审计日志
