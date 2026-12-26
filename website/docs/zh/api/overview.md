---
title: "API 概览"
description: "所有 Kysera 软件包的 API 参考概览"
slug: "/zh/docs/api/overview"
locale: "zh"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API 参考 {#api-reference}

所有 Kysera 软件包的完整 API 文档。

:::info{title="什么是 Kysera？"}
Kysera 是一个基于 Kysely 构建的**类型安全的数据访问工具包**，而非传统的 ORM。它为常见数据库功能提供可组合的模式（Repository、DAL）与插件，同时保留 Kysely 的轻量级理念与对 SQL 的完全控制。
:::

:::tip{title="统一执行层"}
Kysera 现已推出由 `@kysera/executor` 驱动的**统一执行层**。这一基础软件包通过查询拦截，使插件能够无缝兼容 Repository 和 DAL 两种模式。[深入了解架构](#architecture-overview)。
:::

## 架构概览 {#architecture-overview}

Kysera 采用以 `@kysera/executor` 为基础的分层架构：

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**核心概念：**

- **@kysera/executor** 为 Kysely 实例封装了插件拦截能力
- **查询拦截器**（例如软删除过滤、RLS 策略）会通过执行器应用于 Repository 和 DAL 代码中受支持的查询构建器调用。请参阅[拦截限制](/zh/docs/api/executor#limitations)。
- **Repository 扩展**提供如 `repo.softDelete()` 和 `repo.restore()` 等方法，并包装仓储写入操作以实现时间戳和审计日志记录。

## 软件包索引 {#package-index}

### 核心软件包 {#core-packages}

| 软件包                                        | 说明                                         | 包体积 |
| --------------------------------------------- | -------------------------------------------- | ------ |
| [@kysera/core](/zh/docs/api/core)             | 核心工具 —— 错误处理、分页、日志记录器、类型 | ~8 KB  |
| [@kysera/executor](/zh/docs/api/executor)     | **基础层**：统一插件执行层                   | ~8 KB  |
| [@kysera/repository](/zh/docs/api/repository) | 带校验功能的 Repository 模式                 | ~22 KB |
| [@kysera/dal](/zh/docs/api/dal)               | 函数式数据访问层（DAL）                      | ~4 KB  |

### 基础设施软件包 {#infrastructure-packages}

| 软件包                                        | 说明                                             | 包体积 |
| --------------------------------------------- | ------------------------------------------------ | ------ |
| [@kysera/infra](/zh/docs/api/infra)           | 健康检查、重试、断路器、优雅停机                 | ~12 KB |
| [@kysera/dialects](/zh/docs/api/dialects)     | 方言专用工具 —— PostgreSQL、MySQL、SQLite、MSSQL | ~22 KB |
| [@kysera/debug](/zh/docs/api/debug)           | 查询日志、性能分析、SQL 格式化                   | ~5 KB  |
| [@kysera/testing](/zh/docs/api/testing)       | 测试工具与数据工厂                               | ~6 KB  |
| [@kysera/migrations](/zh/docs/api/migrations) | 数据库迁移系统                                   | ~12 KB |

### 插件软件包 {#plugin-packages}

| 软件包                                          | 说明                          | 包体积 |
| ----------------------------------------------- | ----------------------------- | ------ |
| [@kysera/soft-delete](/zh/docs/api/soft-delete) | 软删除功能                    | ~4 KB  |
| [@kysera/timestamps](/zh/docs/api/timestamps)   | 自动时间戳管理                | ~4 KB  |
| [@kysera/audit](/zh/docs/api/audit)             | 全面的审计日志记录            | ~12 KB |
| [@kysera/rls](/zh/docs/api/rls)                 | 面向多租户的行级安全性（RLS） | ~53 KB |

## @kysera/core {#kyseracore}

核心工具，包括错误处理、分页和日志记录。

| 模块                                       | 说明               |
| ------------------------------------------ | ------------------ |
| [Errors](/zh/docs/api/core/errors)         | 多数据库错误解析   |
| [Pagination](/zh/docs/api/core/pagination) | 偏移分页与游标分页 |
| [Logger](/zh/docs/api/core/logger)         | 可配置的日志接口   |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## 软件包依赖关系 {#package-dependencies}

了解依赖层级有助于您选择合适的软件包。实线箭头表示运行时依赖；虚线箭头表示 peer 依赖或仅类型导入：

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

全部四个插件软件包在运行时都依赖 `@kysera/core`，并声明 `@kysera/executor` 为必需的 peer 依赖以使用 `Plugin` 接口；`@kysera/audit`、`@kysera/rls` 和 `@kysera/timestamps` 还声明了 `@kysera/repository` 作为 peer 依赖，用于其 Repository 扩展。在基础设施层中，每个软件包都依赖 `@kysera/core`，而 `@kysera/testing` 还额外将 `@kysera/executor` 和 `better-sqlite3` 声明为 peer 依赖。

:::note
`@kysera/core` 在其 npm `dependencies` 中列出了 `@kysera/executor`，但仅从中导入类型 —— 不会将任何执行器运行时代码打包到核心包中。
:::

**插件能力：**

| 插件特性                              | 支持 Repository | 支持 DAL            |
| ------------------------------------- | --------------- | ------------------- |
| 查询拦截器（`interceptQuery`）        | ✅ 是           | ✅ 是（通过执行器） |
| Repository 扩展（`extendRepository`） | ✅ 是           | ❌ 否               |

**示例：**

- `@kysera/soft-delete`：自动过滤在两者中均可用；`repo.softDelete()` 方法仅在 Repository 中可用
- `@kysera/rls`：RLS 策略在两者中均可用；校验方法仅在 Repository 中可用
- `@kysera/timestamps`：仅支持 Repository（无需查询拦截）
- `@kysera/audit`：仅支持 Repository（无需查询拦截）

## @kysera/executor {#kyseraexecutor}

**基础软件包** - 统一插件执行层，使插件能够同时支持 Repository 和 DAL 模式。[完整文档 →](/zh/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**核心概念：** 为 Kysely 实例封装插件拦截功能，允许在执行前自动修改查询（如过滤、应用策略），同时保持完整的类型安全。

**核心特性：**

- 未注册拦截器插件时零开销
- 自动插件校验（冲突、依赖关系、循环依赖）
- 事务传播 —— 插件在事务中自动生效
- 插件优先级与依赖解析
- 在需要绕过拦截器时可使用 `getRawDb()`

**快速示例：**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

具有完整插件支持的类型安全 Repository 模式实现。[完整文档 →](/zh/docs/api/repository)

| 模块                                             | 说明                |
| ------------------------------------------------ | ------------------- |
| [Factory](/zh/docs/api/repository/factory)       | Repository 工厂函数 |
| [Validation](/zh/docs/api/repository/validation) | 校验工具            |
| [Types](/zh/docs/api/repository/types)           | 类型定义            |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**插件集成：** 内部使用 `@kysera/executor`，同时支持查询拦截器（`interceptQuery`）和 Repository 扩展（`extendRepository`）。

## @kysera/dal {#kyseradal}

函数式数据访问层，支持通过 `KyseraExecutor` 使用查询拦截器构建可组合查询。[完整文档 →](/zh/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**插件集成：** 与 `@kysera/executor` 配合使用，以支持查询拦截器插件（软删除、RLS 等）。DAL 中无法使用 Repository 扩展插件。

## @kysera/dialects {#kyseradialects}

适用于 PostgreSQL、MySQL、SQLite 和 MSSQL 的方言专用工具。[完整文档 →](/zh/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**核心概念：** 为方言专用操作提供统一的适配器接口，使您能够编写可跨 PostgreSQL、MySQL、SQLite 和 MSSQL 运行的可移植代码。

**核心特性：**

- 为所有受支持的方言提供统一的适配器接口
- 连接 URL 解析与构建
- 数据库内省（tableExists、getTableColumns、getTables）
- 错误检测（唯一约束、外键约束、非空约束）
- 方言专用 SQL 辅助函数（escapeIdentifier、getCurrentTimestamp、formatDate）
- 测试工具（truncateAllTables、getDatabaseSize）

**快速示例：**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

面向生产环境应用的基础设施工具。

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

调试与性能分析工具。

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Kysera 应用的测试工具。

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

数据库迁移系统。

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## 插件软件包 {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

将记录标记为已删除，而非真正移除。

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

自动时间戳管理。

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

全面的审计日志记录。

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

面向多租户应用的行级安全性（RLS）。

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## 快速参考 {#quick-reference}

### 创建 Repository {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

原始 Zod 模式不满足 `schemas` 所预期的 `ValidationSchema` 接口 —— 请使用 `zodAdapter()` 进行包装（其他校验器请使用 `valibotAdapter()` / `typeboxAdapter()`）。

### 使用插件（统一方式） {#using-plugins-unified-approach}

借助统一执行层，您可以创建一个携带插件的执行器，使其在 Repository 和 DAL 中均可工作：

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**要点：**

- **查询拦截器插件**（soft-delete、RLS）→ 添加到执行器
- **Repository 扩展插件**（timestamps、audit）→ 添加到 `createORM`（插件容器）
- 两种模式共享相同的查询拦截器，确保行为一致
- `createORM` 是一个插件容器/Repository 管理器，而非传统的 ORM

### 错误处理 {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### 健康检查 {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### 分页 {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### 配合插件使用事务 {#transactions-with-plugins}

对每次写入操作使用事务句柄，对每次 DAL 读取操作使用回调上下文。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## 版本兼容性 {#version-compatibility}

| 软件包 | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| 全部 13 个库 | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` 运行时依赖 | `>=22.18.0` | `>=1.0` |

工作区使用 Kysely 0.29.10。`@kysera/migrations` 必需 Zod `^4.3.6`，`@kysera/repository` 可选使用。有关驱动和运行时测试矩阵，请参阅 [Node.js、Bun 和 Deno](/zh/docs/guides/runtimes)。
## 数据库支持 {#database-support}

下表汇总了各数据库的特性支持情况。具体辅助函数的支持程度有所不同。特别是，[Repository upsert 辅助函数](/zh/docs/api/repository#upsert-helpers)需要显式指定 `ON CONFLICT` 目标，且 Repository 不会将 `RETURNING` 转换为 SQL Server 的 `OUTPUT`。

| 特性 | PostgreSQL | MySQL | SQLite | MSSQL |
| --- | --- | --- | --- | --- |
| RETURNING 子句 | 原生支持 | 模拟实现 | 原生支持 | OUTPUT |
| JSONB 列 | 原生支持 | JSON 类型 | TEXT | NVARCHAR |
| 部分索引 | 支持 | 受限 | 支持 | 筛选索引 |
| 行级安全性 | 原生 + 应用层 | 应用层 | 应用层 | 应用层 |
| 布尔类型 | true/false | 1/0 | 1/0 | BIT (1/0) |
| 分页 | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
