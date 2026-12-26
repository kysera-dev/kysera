---
title: "迁移指南 v0.6 → v0.7"
description: "从 Kysera v0.6 升级到 v0.7"
slug: "/zh/docs/guides/migration-v07"
locale: "zh"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# 迁移指南：v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

本指南介绍如何从 Kysera v0.6 迁移到 v0.7。v0.7 引入了**统一执行层（Unified Execution Layer）**——这是一项重大的架构改进，使插件能够无缝地同时用于 Repository 和 DAL 模式。

## 概述 {#overview}

**v0.7 版本**是一个重要发布，引入了以下特性：

- **@kysera/executor** - 用于支持插件感知查询执行的全新基础包
- **统一插件系统** - 插件现在同时适用于 Repository 和 DAL 模式
- **MSSQL（SQL Server）支持** - 全面支持 Microsoft SQL Server
- **方言感知分页** - 针对每种数据库方言优化的分页功能
- **改进的插件架构** - 更高的性能与灵活性

:::tip{title="对大多数用户无破坏性变更"}
如果您在使用 Repository 或 DAL 时未使用插件，则**无需修改任何代码**。v0.7 API 向后兼容。本指南主要面向希望利用新插件功能的开发者。
:::

## v0.7 新特性 {#whats-new-in-v07}

### 1. 统一执行层（@kysera/executor） {#1-unified-execution-layer-kyseraexecutor}

v0.7 中最大的变化是引入了 `@kysera/executor`，这是一个位于 Kysely 与数据访问层之间的全新基础包：

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

在 v0.6 中，每种模式都直接与 Kysely 交互，因此插件行为仅存在（并局限）于 Repository 内部。在 v0.7 中，两种模式共享同一个执行器（executor），无论查询由哪种模式发起，都会对每条查询应用相同的插件拦截逻辑。

**核心优势：**

- **单一插件系统** - 编写一次插件，即可同时用于 Repository 和 DAL
- **零开销** - 未启用插件时不会产生性能损耗
- **类型安全** - 完整的 TypeScript 支持，保留 Kysely 类型
- **事务传播** - 插件在事务中自动生效

### 2. 插件系统改进 {#2-plugin-system-improvements}

**v0.6 插件架构：**
- 查询拦截器仅适用于 Repository 模式
- DAL 不支持插件
- 每种模式各自拥有独立的插件加载机制

**v0.7 插件架构：**
- `createExecutor` 提供统一的插件拦截能力
- Repository 和 DAL 均可使用查询拦截器插件
- Repository 还额外支持扩展插件（restore()、softDelete() 等）
- 在所有模式中保持一致的插件行为

### 3. MSSQL（SQL Server）支持 {#3-mssql-sql-server-support}

新增对 Microsoft SQL Server 的全面支持：

- 使用 `OFFSET/FETCH NEXT` 实现 MSSQL 专属分页
- 结合 `TOP` 子句优化的游标分页
- 准确的方言检测与 SQL 生成
- 所有分页函数均接受可选的 `dialect: 'mssql'` 参数

### 4. 方言感知分页 {#4-dialect-aware-pagination}

分页函数现已针对每种数据库进行了优化：

| 数据库     | 偏移分页（Offset Pagination） | 游标分页（Cursor Pagination） |
| ---------- | ----------------------------- | ----------------------------- |
| PostgreSQL | `LIMIT/OFFSET`                | 标准 WHERE 子句               |
| MySQL      | `LIMIT/OFFSET`                | 标准 WHERE 子句               |
| SQLite     | `LIMIT/OFFSET`                | 标准 WHERE 子句               |
| MSSQL      | `OFFSET/FETCH NEXT`           | `TOP` 子句                    |

## 破坏性变更 {#breaking-changes}

:::warning{title="破坏性变更"}
尽管 v0.7 大部分保持向后兼容，但仍有几项破坏性变更需要注意。
:::

### 1. 包依赖关系 {#1-package-dependencies}

`@kysera/executor` 现已成为插件系统的基础包：

- `@kysera/repository` 和 `@kysera/dal` 将其作为**常规依赖**包含——在安装这两个包时会自动安装
- 插件包（`@kysera/soft-delete`、`@kysera/rls` 等）将其声明为**对等依赖（peer dependency）**

**所需操作：** 仅当您直接从 `@kysera/executor` 导入（例如 `createExecutor`），或您的包管理器不会自动安装对等依赖时，才需要显式添加 `@kysera/executor`：

```bash
pnpm add @kysera/executor
```

### 2. 插件架构变更 {#2-plugin-architecture-changes}

**v0.6：** 插件直接传递给 `createORM()` 或 Repository 工厂函数。

**v0.7：** 首先通过 `createExecutor()` 加载插件，然后将执行器传递给 `createORM()`。

**变更前（v0.6）：**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**变更后（v0.7）：**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="简化 API"}
实际上，在 v0.7 中 `createORM()` 仍然接受直接传入插件以保持便捷性！两种方式均可使用：

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

如果您同时使用 Repository 和 DAL 模式并希望共享插件，请使用**方式 2**。
:::

### 3. DAL 插件支持 {#3-dal-plugin-support}

**v0.6：** DAL 查询**不支持插件**。所有过滤都需要手动编写。

**v0.7：** DAL 查询通过 `createExecutor()` 支持插件。

**变更前（v0.6）- 手动过滤：**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**变更后（v0.7）- 自动过滤：**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. MSSQL 分页必须包含 ORDER BY {#4-mssql-pagination-requires-order-by}

MSSQL 的 `OFFSET/FETCH NEXT` 语法**强制要求**包含 `ORDER BY` 子句：

**变更前（v0.6）- 没有 ORDER BY 也可能正常工作：**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**变更后（v0.7）- MSSQL 要求必须有 ORDER BY：**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="指定方言"}
`dialect` 参数**不会**自动检测——除非您显式传入，否则 `paginate` 和 `paginateCursor` 默认生成标准的 `LIMIT/OFFSET` SQL。PostgreSQL、MySQL 和 SQLite 无需传入即可正常工作；在 MSSQL 上则必须传入 `dialect: 'mssql'`。若要在运行时自动获取方言，可使用 `@kysera/core` 提供的 `detectDialect(db)`。
:::

## 迁移步骤 {#migration-steps}

### 第 1 步：更新依赖 {#step-1-update-dependencies}

将所有 Kysera 包更新至 v0.7.x：

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**v0.7 新增要求：**
- 若使用插件，现在需要 `@kysera/executor`

### 第 2 步：更新导入 {#step-2-update-imports}

基础用法无需更改导入语句。如果您使用了插件，可能需要导入 `createExecutor`：

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### 第 3 步：更新 Repository 模式（若使用插件） {#step-3-update-repository-pattern-if-using-plugins}

如果您在 Repository 模式中使用了插件：

**变更前（v0.6）：**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**变更后（v0.7）- 方案 1（向后兼容）：**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**变更后（v0.7）- 方案 2（DAL + Repository 推荐用法）：**
```typescript standalone
import { createExecutor } from '@kysera/executor'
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
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**为什么选择方案 2？** 如果您同时使用 Repository 和 DAL 模式，方案 2 允许您在两种模式之间**共享同一个执行器和插件**。

### 第 4 步：更新 DAL 模式（全新插件支持） {#step-4-update-dal-pattern-new-plugin-support}

DAL 模式现已通过 `createExecutor` 支持插件：

**变更前（v0.6）- 无插件：**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**变更后（v0.7）- 启用插件：**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**事务同样生效：**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### 第 5 步：更新 MSSQL 分页（如适用） {#step-5-update-pagination-for-mssql-if-applicable}

如果您使用 MSSQL，请确保所有偏移分页查询都包含 `ORDER BY` 子句：

**变更前（v0.6）：**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**变更后（v0.7）- MSSQL 要求必须有 ORDER BY：**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**游标分页（针对 MSSQL 优化）：**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### 第 6 步：更新测试 {#step-6-update-tests}

如果您在测试中使用了插件，请更新测试初始化代码：

**变更前（v0.6）：**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**变更后（v0.7）：**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="资源清理"}
务必在测试结束或应用关闭时调用 `destroyExecutor(executor)`，以清理插件资源（数据库连接、定时器等）。`executor.destroy()` 只会销毁底层的 Kysely 实例——它**不会**执行插件的 `onDestroy` 钩子。
:::

## v0.7 中的新功能 {#new-features-in-v07}

### 1. 轻量级 CQRS 模式（Repository + DAL） {#1-cqrs-lite-pattern-repository--dal}

您现在可以在同一个应用中同时使用 Repository 和 DAL 模式，并**共享插件**：

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**优势：**
- Repository 负责写操作（可使用 `softDelete()`、`restore()` 等扩展方法）
- DAL 负责复杂读操作（更佳的类型推断、更低的开销）
- 两种模式共享同一套插件
- 单个事务可同时跨越两种模式

### 2. 执行器配置 {#2-executor-configuration}

在运行时配置插件行为：

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. 插件生命周期钩子 {#3-plugin-lifecycle-hooks}

插件现在支持 `onInit` 和 `onDestroy` 生命周期钩子：

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. 插件校验 {#4-plugin-validation}

自动插件校验可检测冲突和缺失的依赖：

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**校验检查项：**
- 重复的插件名称
- 缺失的依赖项
- 相互冲突的插件
- 循环依赖

### 5. 原始数据库访问 {#5-raw-database-access}

在需要时绕过插件拦截器：

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**使用场景：**
- 需要完整数据库访问权限的管理操作
- 插件内部查询（避免双重过滤）
- 对性能要求极高的查询

### 6. 多数据库测试 {#6-multi-database-testing}

在当前 Kysera 代码检出环境中验证迁移时，可以在一次性容器服务上运行多数据库测试套件。根目录命令会委托给 `xec test-docker` 执行，由 Docker Compose 提供 PostgreSQL 和 MySQL。

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

如果 CI 已经预置了专用的测试服务，请配置好主机和端口，等待服务就绪后直接运行测试套件。

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## 弃用通知 {#deprecation-notices}

### 1. 配合插件使用直接传入的 Kysely 实例（软弃用） {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**已弃用的做法：**
在使用插件时将原始 Kysely 实例直接传递给 Repository 或 DAL。

**当前行为（v0.7）：**
仍然有效，但插件不会拦截 DAL 中的查询。

**推荐做法：**
使用 `createExecutor()` 以获得插件支持：

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**时间线：**
- v0.7：软弃用（文档中给出警告）
- v0.8：在控制台输出弃用警告
- v1.0：可能强制要求使用执行器以支持插件

### 2. @kysera/dialects 中的辅助函数（软弃用） {#2-helper-functions-in-kyseradialects-soft-deprecation}

**已弃用的做法：**
诸如 `tableExists(db, table, dialect)` 之类的辅助函数。

**推荐做法：**
使用适配器（adapter）模式：

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**时间线：**
- v0.7：软弃用（文档中给出推荐替代方案）
- 后续版本：可能会被移除，统一采用适配器模式

## 故障排查 {#troubleshooting}

### 问题："Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**原因：** 缺少对等依赖（peer dependency）。

**解决方案：** 安装 `@kysera/executor`：

```bash
pnpm add @kysera/executor
```

### 问题："MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**原因：** MSSQL 的 `OFFSET/FETCH NEXT` 语法要求必须有 ORDER BY 子句。

**解决方案：** 为查询添加 `.orderBy()`：

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### 问题：插件未在 DAL 查询中生效 {#issue-plugins-not-applying-in-dal-queries}

**原因：** 传递了原始 Kysely 实例，而不是执行器。

**解决方案：** 创建执行器并将其传递给 DAL 查询：

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### 问题：测试中出现内存泄漏 {#issue-memory-leak-in-tests}

**原因：** 测试完成后未销毁执行器。

**解决方案：** 在清理阶段调用 `destroyExecutor(executor)`：

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### 问题：升级后出现类型错误 {#issue-type-errors-after-upgrade}

**原因：** 类型定义已过期。

**解决方案：** 清除缓存并重新构建：

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## 性能考量 {#performance-considerations}

### 无插件时的零开销 {#zero-overhead-when-no-plugins}

当未注册任何插件，或插件未使用拦截器时，执行器具有**零开销**：

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### 插件拦截开销 {#plugin-interception-overhead}

基准测试结果（相对于原生 Kysely）：

| 场景                 | 开销  |
| -------------------- | ----- |
| 原生 Kysely          | 1.0x  |
| 无插件的执行器       | ~1.0x |
| 带有 1 个插件的执行器 | ~1.1x |
| 带有 3 个插件的执行器 | ~1.2x |
| 带有 5 个插件的执行器 | ~1.3x |

**优化建议：** 仅在需要的地方使用特定插件，而不是全局启用。

### 事务性能 {#transaction-performance}

事务会以极低的开销继承插件：

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## 测试更新 {#testing-updates}

### 多数据库测试 {#multi-database-testing}

要在当前 Kysera 代码检出中将实验性 SQL Server 与 PostgreSQL 和 MySQL 一同纳入测试，请使用相同的 [Docker 配置](/zh/docs/guides/multi-database#docker-setup)并加上 `--mssql`。Xec 负责启动、测试执行与清理。

```bash
pnpm test:docker --mssql
```

### 测试工具 {#test-utilities}

v0.7 中的新测试工具：

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## 下一步 {#next-steps}

迁移到 v0.7 后：

1. **阅读执行器文档：** [API 参考](/zh/docs/api/executor)
2. **探索插件功能：** [插件概览](/zh/docs/plugins/overview)
3. **查阅最佳实践：** [最佳实践指南](/zh/docs/guides/best-practices)
4. **尝试 CQRS-lite 模式：** [Repository 与 DAL 对比指南](/zh/docs/guides/dal-vs-repository)
5. **查看 MSSQL 支持：** [方言 API](/zh/docs/api/dialects)

## 获取帮助 {#getting-help}

如果在迁移过程中遇到问题：

- **文档：** 查阅 [API 参考](/zh/docs/api/overview)
- **GitHub Issues：** [报告 Bug 或提问](https://github.com/kysera-dev/kysera/issues)

## 另请参阅 {#see-also}

- [Executor API](/zh/docs/api/executor) - 完整的执行器参考
- [Repository API](/zh/docs/api/repository) - Repository 模式参考
- [DAL API](/zh/docs/api/dal) - 函数式 DAL 参考
- [最佳实践](/zh/docs/guides/best-practices) - 生产环境模式
- [Repository 与 DAL 对比](/zh/docs/guides/dal-vs-repository) - 模式对比
- [分页指南](/zh/docs/guides/pagination) - MSSQL 分页支持
- [方言 API](/zh/docs/api/dialects) - 多数据库支持
