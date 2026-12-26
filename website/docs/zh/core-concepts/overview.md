---
title: "概览"
description: "Kysera 的核心概念与架构"
slug: "/zh/docs/core-concepts/overview"
locale: "zh"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# 核心概念概览 {#core-concepts-overview}


Kysera 是一个基于分层架构构建的**类型安全数据访问工具包**，允许你在保持完整类型安全与生产就绪性的同时，按需选用所需能力。

:::info{title="Kysera 不是什么"}
Kysera **不是传统的 ORM**。它没有：

- 实体映射或 Active Record 模式
- Unit of Work 或 Identity Map
- 延迟加载或自动关联加载
- 隐藏的状态管理或变更追踪

相反，Kysera 在 Kysely 查询构建器之上提供了轻量级模式（Repository、DAL）以及插件系统。
:::

## 分层架构 {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

这里的层级代表采用梯度，而非包依赖关系——每一层都是可选的，且基础设施包位于技术栈旁侧而非内部（没有其他包依赖它们）。完整的实际依赖关系图请参阅[架构](/zh/docs/core-concepts/architecture)。

### 第 0 层：Kysely 基础 {#layer-0-kysely-foundation}

你可以直接使用 Kysely，无需任何 Kysera 封装：

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### 第 1 层：核心工具 {#layer-1-core-utilities}

极简的核心包（约 8KB）提供了基础实用工具：

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### 第 2 层：基础层 — 统一执行 {#layer-2-foundation-layer---unified-execution}

`@kysera/executor` 包是 Kysera 插件系统的**基础**，为 Kysely 提供了一个具备插件感知能力的包装器：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**核心特性：**

- **查询拦截** - 插件可在查询执行前修改查询
- **零开销** - 未注册拦截器插件时无任何性能损耗
- **类型安全** - 完整保留 Kysely 类型的 TypeScript 支持
- **事务传播** - 插件在事务中自动生效
- **插件校验** - 检测冲突、缺失依赖和循环依赖

**为什么 `@kysera/executor` 是基础层：**

- **实现统一插件系统** - 插件同时适用于 Repository 和 DAL 模式
- **查询拦截** - 无需改动业务代码即可实现自动过滤（软删除、RLS）
- **极简依赖** - `@kysera/dal` 和 `@kysera/repository` 共同依赖的专注核心包
- **事务传播** - 插件在嵌套事务中自动生效

### 第 1.5 层：基础设施（按需引入） {#layer-15-infrastructure-opt-in}

从独立包中按需引入生产级工具：

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### 第 3 层：数据访问 {#layer-3-data-access}

选择你的数据访问风格：

**Repository 模式** - 带校验与**完整插件支持**的结构化 CRUD：

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**函数式 DAL** - 通过 `KyseraExecutor` 支持类型推导查询与**查询拦截器**：

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="在 Repository 与 DAL 之间选择"}
现在这两种模式均通过 `@kysera/executor` 支持查询拦截器插件：

- **Repository**：查询拦截器 + 扩展方法（例如 `repo.softDelete()`）
- **配合 KyseraExecutor 的 DAL**：仅查询拦截器（自动过滤）
- **不配合 KyseraExecutor 的 DAL**：不支持插件（全部手动处理）

当你需要扩展方法和校验能力时，使用 **Repository**。
当你需要插件过滤能力但不想引入 Repository 开销时，使用**配合 KyseraExecutor 的 DAL**。
详细对比请参阅[Repository 与 DAL 对比指南](/zh/docs/guides/dal-vs-repository)。
:::

### 第 4 层：插件 {#layer-4-plugins}

使用插件扩展 Repository 功能：

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## 核心概念 {#key-concepts}

### 统一执行层 {#unified-execution-layer}

`@kysera/executor` 包提供了 `KyseraExecutor`，这是一个具备插件感知能力的 Kysely 包装器：

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

这带来了以下能力：

1. **插件拦截** - 在查询执行前修改查询
2. **事务传播** - 插件在事务中自动生效
3. **统一插件系统** - 相同的插件可同时用于 Repository 和 DAL 模式

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**插件类型：**

- **查询拦截器**（`interceptQuery`） - 同时适用于 Repository 和 DAL
- **Repository 扩展**（`extendRepository`） - 仅适用于 Repository

### Executor 模式（旧版） {#executor-pattern-legacy}

`Executor` 类型允许工厂函数同时兼容 Kysely 和 Transaction：

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

如今该模式已由 `KyseraExecutor` 增强，为其扩展了插件支持：

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### 智能校验 {#smart-validation}

Kysera 采用智能校验策略以获得最佳性能：

- **输入校验**：始终启用（校验用户输入数据）
- **输出校验**：可配置（开发环境与生产环境区分）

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
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### 类型映射 {#type-mapping}

Kysera 通过三层类型系统保持完整的类型安全：

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## 下一步 {#whats-next}

- [架构](/zh/docs/core-concepts/architecture) - 深入了解架构设计
- [Repository 模式](/zh/docs/core-concepts/repository-pattern) - 学习 Repository 的用法
- [Repository 与 DAL](/zh/docs/guides/dal-vs-repository) - 选择合适的数据访问模式
- [事务](/zh/docs/core-concepts/transactions) - 事务处理
- [校验](/zh/docs/core-concepts/validation) - 校验策略
- [错误处理](/zh/docs/core-concepts/error-handling) - 错误类型与解析
