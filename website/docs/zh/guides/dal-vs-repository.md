---
title: "Repository 与 DAL 对比"
description: "在 Repository 模式和函数式 DAL 之间做出选择"
slug: "/zh/docs/guides/dal-vs-repository"
locale: "zh"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository 与函数式 DAL {#repository-vs-functional-dal}

Kysera 提供了两种数据访问方式：**Repository 模式**（`@kysera/repository`）和**函数式 DAL**（`@kysera/dal`）。本指南将帮助你为项目选择合适的方式。

## 快速决策指南 {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## 架构对比 {#architecture-comparison}

### Repository 模式 {#repository-pattern}

Repository 模式在数据库表之上提供了**面向对象**的数据访问抽象：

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

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### 函数式 DAL {#functional-dal}

函数式 DAL 提供了具有自动类型推断的**可组合查询函数**：

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## 功能对比 {#feature-comparison}

| 特性 | Repository | 函数式 DAL |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **编程范式** | 面向对象 | 函数式 |
| **抽象层级** | 高（Repository 方法） | 低（查询函数） |
| **类型推断** | 显式泛型 | 从查询自动推断 |
| **查询拦截器插件** | ✅ 原生支持 | ✅ 原生支持（通过 createExecutor） |
| **Repository 扩展插件** | ✅ 原生支持 | ❌ 不支持 |
| **数据验证** | 内置（Zod、Valibot 等） | 手动 |
| **事务 API** | `repo.transaction()` | `withTransaction()` |
| **打包体积** | ~12 KB | ~7 KB |
| **学习曲线** | 适中 | 较陡 |
| **样板代码** | 较多 | 较少 |
| **Tree-Shaking** | 中等 | 极佳 |
| **测试方式** | Mock Repository | Mock 函数或上下文 |
| **插件支持** | 完整支持 | 通过 createExecutor 支持 |

## 架构深入解析 {#architecture-deep-dive}

要理解插件在这两种模式下的工作方式，需要深入了解其内部架构。

### 插件系统架构 {#the-plugin-system-architecture}

Kysera 的插件系统包含两种不同的机制：

1. **查询拦截器**（`interceptQuery`）——在执行前修改查询构建器
2. **Repository 扩展**（`extendRepository`）——向 Repository 添加新方法

两种模式都通过 `@kysera/executor` 支持**查询拦截器**。只有 Repository 支持 **Repository 扩展**。

### 插件拦截模型 {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### KyseraExecutor 如何为 DAL 启用插件 {#how-kyseraexecutor-enables-dal-plugins}

`createQuery` 函数既可以接收原始 Kysely 实例，也可以接收 `KyseraExecutor`：

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` 通过 `DB_CONTEXT_SYMBOL` 标记识别现有的 `DbContext` 并原样透传；其他任何对象（原始 Kysely 或 `KyseraExecutor`）都会使用 `createContext` 进行包装。

当你将 `KyseraExecutor` 传递给 DAL 查询时：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` 是一个 **Proxy**，它会拦截 `selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`（MySQL）以及 `mergeInto` 调用，并在返回查询构建器之前应用所有插件的 `interceptQuery` 钩子。

### 技术差异 {#the-technical-difference}

| 维度 | Repository | 使用 createExecutor 的 DAL | 不使用 createExecutor 的 DAL |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **查询构建** | 通过 Repository 方法 | 直接调用 `ctx.db.xxx()` | 直接调用 `ctx.db.xxx()` |
| **拦截点** | KyseraExecutor Proxy | KyseraExecutor Proxy | 无 |
| **查询拦截器** | ✅ 支持 | ✅ 支持 | ❌ 不可用 |
| **Repository 扩展** | ✅ 支持 | ❌ 不可用 | ❌ 不可用 |
| **方法扩展** | `extendRepository` 包装 CRUD 方法 | 不适用——没有可包装的方法 | 不适用——没有可包装的方法 |

## 插件系统 {#plugin-system}

### 插件架构 {#plugin-architecture}

Kysera 插件具有两种集成机制：

1. **查询拦截器**（`interceptQuery`）——同时适用于 Repository 和 DAL（通过 `KyseraExecutor`）
2. **Repository 扩展**（`extendRepository`）——仅适用于 Repository 模式

### 插件工作原理 {#how-plugins-work}

插件使用以下接口定义：

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### 不同模式下的插件行为 {#plugin-behavior-by-pattern}

| 插件 | Repository | 使用 KyseraExecutor 的 DAL | 不使用 KyseraExecutor 的 DAL |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | 自动过滤 `deleted_at IS NULL` + 扩展方法 | 自动过滤 `deleted_at IS NULL` | 必须手动过滤 |
| **@kysera/timestamps** | 自动设置 `created_at`/`updated_at` | 不适用（使用 `extendRepository`） | 必须手动设置 |
| **@kysera/audit** | 自动记录所有变更日志 + 扩展方法 | 不适用（使用 `extendRepository`） | 必须手动记录 |
| **@kysera/rls** | 按租户自动过滤并校验访问权限 | 按租户自动过滤 | 上下文可用，需手动过滤 |

**关键洞察：** 仅使用 `interceptQuery` 的插件（如软删除过滤和 RLS 过滤）在使用 `KyseraExecutor` 时可以与 DAL 配合工作。而依赖 `extendRepository` 的插件（如 audit 的 `restoreFromAudit()` 方法或 timestamps 的自动设置）仅适用于 Repository。

### 示例：软删除 {#example-soft-delete}

**Repository（自动过滤 + 扩展方法）：**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**使用 createExecutor 的 DAL（仅自动过滤）：**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**不使用 createExecutor 的 DAL（手动过滤）：**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## RLS（行级安全性）兼容性 {#rls-row-level-security-compatibility}

### Repository 与 RLS {#repository-with-rls}

RLS 与 Repository 无缝协作（自动过滤 + 校验）：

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
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL 与 RLS（通过 createExecutor） {#dal-with-rls-via-createexecutor}

使用 `createExecutor` 时，RLS 过滤会自动生效：

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### 不使用 createExecutor 的 DAL（手动过滤） {#dal-without-createexecutor-manual-filtering}

如果不使用 `createExecutor`，RLS 上下文仍然可用，但需要手动进行过滤：

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### RLS 功能支持情况 {#rls-feature-support}

| RLS 功能 | Repository | 使用 createExecutor 的 DAL | 不使用 createExecutor 的 DAL |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()` | ✅ 支持 | ✅ 支持 | ✅ 支持 |
| `rlsContext.getContextOrNull()` | ✅ 支持 | ✅ 支持 | ✅ 支持 |
| `rlsContext.asSystemAsync()` | ✅ 支持 | ✅ 支持 | ✅ 支持 |
| 自动 SELECT 过滤 | ✅ 支持 | ✅ 支持 | ❌ 不支持 |
| 自动变更校验 | ✅ 支持 | ❌ 不支持（扩展方法） | ❌ 不支持 |
| `repo.withoutRLS()` | ✅ 支持 | ❌ 不支持（扩展方法） | ❌ 不支持 |
| `repo.canAccess()` | ✅ 支持 | ❌ 不支持（扩展方法） | ❌ 不支持 |

## 事务处理 {#transaction-handling}

两种模式都支持事务，但 API 不同：

### Repository 事务 {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### DAL 事务 {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## 结合两种模式（CQRS-lite） {#combining-both-patterns-cqrs-lite}

你可以通过 `orm.transaction()` 在同一个应用中使用 **CQRS-lite** 模式来结合两种方式：

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="CQRS-lite 模式"}
`orm.transaction()` 方法会创建一个同时兼容 Repository 和 DAL 模式的 `DbContext`。两者共享相同的插件拦截器，从而确保行为一致。此外，Repository 还能获得插件提供的扩展方法。
:::

:::warning{title="Repository 不会自动加入事务"}
使用 `orm.createRepository()` 创建的 Repository 会保持绑定在基础执行器上。在 `orm.transaction()` 内部直接调用 `userRepo.create()` 会运行在事务**之外**——写入操作不会随事务回滚。请务必在回调内部使用 `repo.withTransaction(trx)` 重新绑定；重新绑定后的 Repository 会保留所有插件。
:::

## 何时使用哪种模式 {#when-to-use-each-pattern}

### 适用 Repository 的场景： {#use-repository-when}

- 你需要 **Repository 扩展方法**（`restoreFromAudit()`、Repository 自动时间戳）
- 你需要在所有操作上使用**自动验证**（Zod、Valibot 等）
- 你的团队更偏好 **OOP 模式**
- 你希望所有表都拥有**一致的 API**
- 你正在构建**传统分层架构**
- 你同时需要插件的查询拦截器和扩展方法

### 适用带有 createExecutor 的 DAL 的场景： {#use-dal-with-createexecutor-when}

- 你需要**查询拦截器插件**（软删除过滤、RLS 过滤）
- 你需要超出 CRUD 范畴的**复杂自定义查询**
- 你更偏好**函数式编程**模式
- 你希望从查询中获得**最大化的类型推断**
- **打包体积**至关重要（DAL 为 7 KB，而 Repository 为 12 KB）
- 你正在使用**垂直切片架构（Vertical Slice Architecture）**
- 你希望查询代码与功能代码**就近存放（colocated）**
- 你不需要 Repository 扩展方法

### 适用不带 createExecutor 的 DAL 的场景： {#use-dal-without-createexecutor-when}

- 你不需要任何插件
- 你希望获得**极低的开销**并直接访问 Kysely
- 你正在构建简单的 CRUD 操作
- 可以在需要时手动实现插件功能

### 两者结合使用的场景： {#use-both-when}

- 使用 Repository 处理需要完整插件支持的**写操作**（创建、更新、删除）
- 使用 DAL 处理**复杂读操作**（报表、分析、聚合查询）
- 你希望通过 `createExecutor` 在两种模式之间共享插件
- 不同团队有不同的编码偏好
- 正在从一种模式渐进式迁移到另一种模式

## 迁移指南 {#migration-guide}

### 从 Repository 迁移到 DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### 从 DAL 迁移到 Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## 最佳实践 {#best-practices}

### 针对 Repository {#for-repository}

1. **保持 Repository 精简** - 仅负责数据访问，不包含业务逻辑
2. **使用工厂模式**进行依赖注入
3. **定义清晰的 schema**，用于创建/更新操作
4. **不要手动排序插件** - 执行顺序由插件 `priority`（RLS 1000 → 软删除 500 → 时间戳 100 → 审计 50）决定，而非数组顺序

### 针对 DAL {#for-dal}

1. **创建可复用的查询函数**，用于常见操作
2. **使用组合工具函数**（`compose`、`parallel`、`chain`）
3. **创建中间件辅助函数**，用于横切关注点
4. **使用 `createTransactionalQuery`** 处理需要事务的操作

### 两者通用 {#for-both}

1. **选择一种模式作为主要模式**，以避免混淆
2. 在项目 README 中**记录你的选择**
3. 在每个模块/功能中**保持一致**
4. **充分测试** - 两种模式有着不同的测试方法

## 另请参阅 {#see-also}

- [Repository API](/zh/docs/api/repository) - Repository 模式参考
- [DAL API](/zh/docs/api/dal) - 函数式 DAL 参考
- [插件概览](/zh/docs/plugins/overview) - 插件系统架构
- [RLS 插件](/zh/docs/plugins/rls) - 行级安全性（Row-Level Security）
- [最佳实践](/zh/docs/guides/best-practices) - 生产环境模式
