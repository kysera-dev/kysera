---
title: "@kysera/dal"
description: "函数式数据访问层 API 参考"
slug: "/zh/docs/api/dal"
locale: "zh"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Kysera 的函数式数据访问层——提供查询函数、上下文传递、插件支持以及组合工具。

## 安装 {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## 概述 {#overview}

**依赖：** `@kysera/core`、`@kysera/executor`（peer 依赖：kysely >=0.29.0）

`@kysera/dal` 提供了一种函数式的数据库访问方式，作为传统 Repository 模式的替代方案。你无需编写类和实例方法，而是编写可组合、类型安全且易于测试的**查询函数**。

:::info
传入 Kysera 执行器即可共享查询拦截器，例如软删除过滤器和 RLS 策略。时间戳注入和审计日志属于 Repository 扩展功能；直接使用 DAL 进行写入操作时，需要自行处理这些特性。
:::

## 核心特性 {#key-features}

- **查询函数** - 使用纯函数替代 Repository 方法
- **类型推断** - 根据查询自动推断返回类型
- **上下文传递** - 显式的数据库上下文（无需依赖注入容器）
- **插件支持** - 通过集成 `@kysera/executor` 自动实现插件拦截
- **事务支持** - 一流的事务处理能力，并自动传播插件
- **组合工具** - 使用 `compose`、`chain`、`parallel`、`conditional`、`mapResult` 组合查询
- **精简依赖** - 仅包含 `@kysera/core` 和 `@kysera/executor` 运行时依赖（peer 依赖：Kysely）
- **完整类型支持** - 全面支持 TypeScript，并开启严格模式

## 快速开始 {#quick-start}

### 基本用法（不使用插件） {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### 配合插件使用（通过 KyseraExecutor） {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## 核心概念 {#core-concepts}

### 查询函数 {#query-functions}

查询函数是函数式 DAL 的核心构建块。它们接收一个数据库上下文和参数，并返回一个包含结果的 Promise：

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**返回类型推断：** TypeScript 会根据你的查询自动推断返回类型：

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### 数据库上下文 {#database-context}

`DbContext` 封装了 Kysely 实例、Transaction 或 KyseraExecutor，提供有关执行上下文的元数据：

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### 事务 {#transactions}

`withTransaction()` 会保留当前激活的执行器链、插件元数据以及 schema。已禁用的拦截器会保持禁用状态。请将回调中的上下文传递给属于该事务的每一个查询。若需要与 Repository 混用，请使用[事务重绑定](/zh/docs/core-concepts/transactions)。

在单个事务中以原子方式执行多个查询：

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**事务中的插件传播：** 使用 `KyseraExecutor` 时，插件会自动传播到事务上下文中：

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## 组合工具 {#composition-utilities}

### compose {#compose}

按顺序组合两个查询：

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

链式执行多个转换操作：

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

并发执行多个查询：

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

按条件执行查询：

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

转换数组结果：

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API 参考 {#api-reference}

### 上下文管理 {#context-management}

#### createContext {#createcontext}

从任意数据库实例创建数据库上下文。

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**参数：**

- `db` - 数据库实例（Kysely、Transaction、KyseraExecutor 或 KyseraTransaction）
- `options` - 可选配置对象或布尔值（传入布尔值是为了向后兼容 `isTransaction`）

**返回值：** 包含以下属性的 `DbContext<DB>`：

- `db` - 数据库实例（如果指定了 schema，则已包装该 schema）
- `isTransaction` - 布尔值，表示该上下文是否处于事务中
- `schema` - PostgreSQL schema（如果已指定）

**说明：**

- 支持原生 Kysely 实例以及支持插件的 KyseraExecutor
- 使用 KyseraExecutor 时，插件会自动保留在上下文中
- 事务状态通过数据库实例上的 `isTransaction` 属性检测
- 上下文是不可变的——任何修改都会返回一个新的上下文
- 指定 `schema` 时，db 实例会通过 `.withSchema(schema)` 进行包装

**与 @kysera/executor 集成：**

当你向 `createContext()` 传入 `KyseraExecutor` 时，该执行器的插件拦截器会自动对所有使用此上下文的查询生效。这使得 DAL 查询无需额外配置即可自动享受过滤功能（如软删除、RLS）。

**示例：**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

用于创建限定到特定 schema 的上下文的便捷函数。

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**参数：**

- `db` - 数据库或执行器实例（不支持事务——事务请使用 `createContext`）
- `schema` - 用于限定所有查询作用域的 PostgreSQL schema 名称

**返回值：** 已应用该 schema 的 `DbContext<DB>`

**说明：**

- 当仅需指定 schema 时，API 比 `createContext` 更简洁
- 不接受 `Transaction<DB>` 或 `KyseraTransaction<DB>`（仅限顶层实例）
- 内部调用 `createContext(db, { schema })`

**使用场景：**

1. **多租户应用（schema-per-tenant 模式）：**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **领域隔离：**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

使用数据库上下文执行一个函数。

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

创建一个非事务上下文。同时支持 Kysely 和 KyseraExecutor 实例。

**示例：**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

检查上下文是否处于事务中。

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**示例：**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

将任意受支持的输入规范化为 `DbContext`。

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

如果输入本身已经是 `DbContext`（通过 `isDbContext()` 检测），则原样返回；否则使用 `createContext()` 进行包装。这也是内置组合工具（`compose`、`chain`、`parallel` 等）内部使用的规范化函数——当你需要编写自己的组合器，使其既能接收上下文也能接收原生数据库实例时，可以调用它：

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### 查询创建 {#query-creation}

#### createQuery {#createquery}

创建一个带类型推断的查询函数。

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

查询函数是函数式 DAL 的核心构建块。它们接收一个数据库上下文和参数，并返回一个 Promise。返回结果类型会根据查询自动推断。同时支持原生 Kysely 实例以及支持插件的 KyseraExecutor。

**示例：**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

创建一个必须在事务中执行的查询函数。

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

如果在事务上下文之外调用，将抛出错误。

**示例：**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

在事务中执行一个函数。

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**参数：**

- `db` - 数据库实例（Kysely 或 KyseraExecutor）或现有的 `DbContext`（传入上下文可保留其 schema 并支持保存点嵌套）
- `fn` - 在事务上下文中执行的函数
- `options` - 可选的事务选项（隔离级别、日志记录器、回滚错误处理——详见下文）

**返回值：** `Promise<T>` - 函数的执行结果

**说明：**

- 如果数据库是 `KyseraExecutor`，插件会通过 `wrapTransaction()` 自动传播到事务上下文中
- 对于普通 Kysely 实例，则创建一个不带插件的标准 Kysely 事务
- 函数会接收一个 `isTransaction: true` 的 `DbContext<DB>`
- 遵循 Kysely 的事务语义（成功时自动提交，出错时自动回滚）
- 传入现有的 `DbContext`（例如来自 `createSchemaContext`）会在事务上下文中保留其 schema

**嵌套事务（保存点）：**

`withTransaction()` 支持嵌套。在现有事务内部调用时，它不会开启新的顶层事务，而是自动创建一个保存点（`SAVEPOINT kysera_sp_N`；在 MSSQL 上为 `SAVE TRANSACTION`）。成功时释放保存点；如果嵌套函数抛出异常，则仅回滚该保存点，外层事务仍保持完整：

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**切勿**在事务内部调用 `ctx.db.transaction().execute()` 来获取保存点——这会尝试开启嵌套顶层事务，而 Kysely 0.29 会拒绝该操作。请改用嵌套的 `withTransaction()` 调用。

**事务选项：**

`options` 参数允许指定隔离级别：

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注意：** `isolationLevel` 选项会传递给 Kysely，但并非所有数据库驱动都支持该选项。请查阅你的数据库和驱动文档以确认隔离级别的支持情况。

**示例：**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**配合 KyseraExecutor 使用（自动传播插件）：**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### 组合工具 {#composition-utilities-1}

#### compose {#compose-1}

按顺序组合两个查询函数。第一个查询的结果会传递给第二个查询。

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**示例：**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

对查询结果链式执行多个操作。

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

需要超过 7 个转换步骤？可以对链式查询再次链式调用：`chain(chain(getUser, t1, ..., t7), t8, t9)`。

**示例：**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

并行执行多个查询。所有查询接收相同的参数并并发执行。

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**示例：**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

按条件执行查询。

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**示例：**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

对查询结果进行映射转换。

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**示例：**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript 类型 {#typescript-types}

### DbContext {#dbcontext}

查询函数的数据库上下文。同时支持原生 Kysely 实例和支持插件的 KyseraExecutor。

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="始终通过 API 创建上下文"}
`DbContext` 包含 `[DB_CONTEXT_SYMBOL]: true` 标记属性。手写的对象字面量（如 `{ db, isTransaction: false }`）缺少该标记，无法通过 `isDbContext()` 检查——DAL 函数会将其当作原生数据库实例处理（从而丢失 schema 保留等特性）。请始终使用 `createContext()`、`createSchemaContext()` 或 `toContext()` 创建上下文。
:::

**Schema 属性：**

当设置了 `schema` 时，所有通过 `ctx.db` 执行的查询都会使用指定的 PostgreSQL schema，而不是默认值（通常为 'public'）。该 schema 通过 Kysely 的 `.withSchema()` 方法应用。

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

查询函数签名。查询函数接受数据库上下文或任意数据库实例以及参数，并返回一个包含结果的 Promise。

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

事务执行的选项。

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注意：** `isolationLevel` 选项仅适用于顶层事务——它会在事务开始前通过 Kysely 的 `transactionBuilder.setIsolationLevel()` 设置。对于嵌套（保存点）调用，该选项会被忽略，且不同驱动的支持情况各异；请查阅您的数据库和驱动文档以了解隔离级别支持情况。

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

扩展的事务选项，支持日志记录器和回滚错误处理。

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**示例：**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

当在事务上下文之外执行事务型查询时抛出的错误。

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

继承自 `@kysera/core` 的 `DatabaseError`，以保持一致的错误层次结构——它带有 `code: 'DB_TRANSACTION_FAILED'` 并支持 `.toJSON()`。

**默认消息：** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**抛出时机：** 当使用 `createTransactionalQuery()` 创建的查询在事务外部被调用时。

**示例：**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### 类型推断工具 {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

并行查询执行的结果类型。

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**注意：** 该类型有 3 个类型参数：`DB`（数据库 schema）、`TArgs`（查询参数）和 `T`（查询对象）。

### 高级 Symbol 与工具 {#advanced-symbols-and-utilities}

针对高级用例（测试、自定义上下文检测、调试），DAL 导出了内部 symbol：

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**导出的 Symbol：**

- **`DB_CONTEXT_SYMBOL`** - 用于标识 `DbContext` 对象的 Symbol。检查对象是否为上下文：`obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - 在 `withTransaction()` 期间设置到数据库实例上的 Symbol 标记。用于嵌套事务检测。
- **`SAVEPOINT_COUNTER_SYMBOL`** - 镜像记录为某个数据库实例分配的最新保存点 ID 的 Symbol。计数器本身是进程全局且单调递增的——保存点名称（`kysera_sp_N`）在整个进程范围内唯一，而不是在每个事务中按 `1..n` 编号。这确保了即使涉及派生实例（如 `withSchema()`、executor 重新包装）时名称也不会冲突。

**类型守卫：**

- **`isDbContext<DB>(obj)`** - 类型守卫，如果 `obj` 是有效的 `DbContext` 对象则返回 `true`

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="内部 Symbol"}
这些 symbol 是为高级用例导出的，但仍属于内部 API。仅在必要时使用（例如测试、调试、自定义上下文管理）。symbol 的值可能会在不同版本之间发生变化。
:::

### 重新导出的 Executor 类型 {#re-exported-executor-types}

为方便使用，`@kysera/dal` 重新导出了 `@kysera/executor` 中的类型：

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**重新导出的类型：**

- **`Plugin`** - 用于创建自定义插件的插件接口
- **`KyseraExecutor<DB>`** - 支持插件的 Kysely 包装器类型
- **`KyseraTransaction<DB>`** - 支持插件的 Transaction 包装器类型
- **`AnyKyseraExecutor<DB>`** - `KyseraExecutor` 或 `KyseraTransaction` 的联合类型
- **`QueryBuilderContext`** - 传递给 `interceptQuery` 钩子的上下文
- **`ExecutorConfig`** - 用于创建 executor 的配置
- **`KyseraExecutorMarker<DB>`** - 用于标识 executor 的标记接口
- **`PluginValidationDetails`** - 插件验证错误的详细信息
- **`PluginValidationErrorType`** - 插件验证错误的类型

**重新导出的类：**

- **`PluginValidationError`** - 当插件验证失败时抛出的错误

:::note{title="未重新导出的 Executor 函数"}
诸如 `createExecutor()`、`destroyExecutor()`、`isKyseraExecutor()`、`getPlugins()`、`getRawDb()` 和 `wrapTransaction()` 等函数**不会**从 `@kysera/dal` 重新导出。请直接从 `@kysera/executor` 导入它们：

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Schema 相关函数（DAL 原生）：**

- **`createSchemaContext()`** - 创建限定 schema 作用域的上下文（见上文）
- **`CreateContextOptions`** - 包含 `schema` 属性的选项接口

有关 executor 类型和函数的完整详情，请参阅 [@kysera/executor 文档](/zh/docs/api/executor)。

### 事务中的 Schema 保留 {#schema-preservation-in-transactions}

在配合启用了 schema 的上下文使用 `withTransaction()` 时，请传入**上下文对象本身**（而不是 `ctx.db`），schema 将自动保留：

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**工作原理：**

1. `withTransaction()` 使用 `isDbContext()` 检查其第一个参数——只有真正的 `DbContext`（带有 `DB_CONTEXT_SYMBOL` 标记）才会暴露父级的 `schema`
2. 事务会使用父级的 schema 通过 `.withSchema()` 进行包装
3. 生成的上下文同时设置了 `isTransaction: true` 和 `schema`
4. 嵌套保存点同样会保留该 schema

:::caution{title="传入上下文，而非 ctx.db"}
如果您传入的是 `ctx.db`（或原生 executor）而不是上下文对象，`isDbContext()` 将返回 `false`，且 `txCtx.schema` 将为 `undefined`——仅当把 `DbContext` 本身传入 `withTransaction()` 时，`txCtx.schema === 'tenant_123'` 这一保证才成立。
:::

## 插件集成 {#plugin-integration}

:::tip{title="KyseraExecutor 集成"}
**DAL 与 `@kysera/executor` 无缝集成以提供插件支持！** 当您将 `KyseraExecutor` 传递给 DAL 查询时，诸如 `@kysera/soft-delete` 和 `@kysera/rls` 等查询拦截器插件会自动生效。
:::

### 插件支持的工作原理 {#how-plugin-support-works}

DAL 通过与 `@kysera/executor` 集成来启用插件支持。该集成通过插件系统的两种机制实现：

1. **`interceptQuery`** - 修改查询构建器（添加 WHERE 子句、过滤条件、策略） - **✅ 通过 KyseraExecutor 在 DAL 中完全支持**
2. **`extendRepository`** - 向仓储（Repository）添加方法（如 softDelete、restore 等） - **⚠️ 仅限 Repository（不适用于 DAL）**

### 在 DAL 中使用插件 {#using-plugins-with-dal}

要在 DAL 中使用插件，请使用您的插件创建一个 `KyseraExecutor`，并将其传递给查询函数：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**使用 DAL + KyseraExecutor 可获得的功能：**

- ✅ **查询拦截器**（`interceptQuery`） - 自动过滤和 RLS 策略（审计日志基于 `extendRepository` 实现，因此不会在 DAL 路径上应用——请参阅下方矩阵）
- ✅ **事务插件传播** - 插件会在 `withTransaction()` 中自动生效
- ✅ **类型安全** - 完整的 TypeScript 支持，并保留数据库 schema
- ⚠️ **无仓储扩展**（`extendRepository`） - 不提供诸如 `repo.softDelete()` 等便捷方法

DAL 可以获得自动过滤和策略能力，但不包含仓储的便捷方法。这非常适合读多写少的操作和复杂查询——既能享受插件行为，又无需编写仓储样板代码。

### 插件兼容性矩阵 {#plugin-compatibility-matrix}

| 插件                  | Repository                       | 使用 KyseraExecutor 的 DAL  | 不使用 KyseraExecutor 的 DAL        |
| --------------------- | -------------------------------- | --------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | 自动过滤 + 便捷方法              | 自动过滤 ✅                 | 需要手动过滤                        |
| `@kysera/timestamps`  | 自动时间戳                       | 不适用（使用 extendRepository） | 需要手动处理时间戳                  |
| `@kysera/audit`       | 自动日志记录 + 便捷方法          | 不适用（使用 extendRepository） | 需要手动记录日志                    |
| `@kysera/rls`         | 自动过滤 + 验证                  | 自动过滤 ✅                 | 上下文可用，需手动过滤              |

### 插件示例 {#plugin-examples}

#### 基本插件用法 {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### 支持插件传播的事务 {#transactions-with-plugin-propagation}

当配合 `KyseraExecutor` 使用 `withTransaction()` 时，插件会自动传播到事务上下文：

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**事务上下文如何保留**

顶层事务构建器根据提供的数据库或上下文创建。Kysera executor 会将其当前激活的拦截器和元数据传递给事务。DAL 将其标记为事务性上下文，保留父级 schema 并传递给回调函数。若从完整配置的插件列表中重建链路，则会重新启用已禁用的拦截器。而原生 Kysely 实例没有可继承的 Kysera 链路。

### 手动集成模式（不使用 KyseraExecutor） {#manual-integration-patterns-without-kyseraexecutor}

如果您不使用 `KyseraExecutor`，仍然可以手动实现类似插件的行为：

#### DAL 中的软删除 {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### DAL 中的时间戳 {#timestamps-in-dal}

使用 `@kysera/core` 中的 `formatTimestampForDb` 生成符合方言规范的时间戳字符串（MySQL/MSSQL 不接受 ISO 8601 的 `T` 分隔符和 `Z` 后缀）：

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### DAL 中的 RLS 上下文 {#rls-context-in-dal}

可以在 DAL 中访问 RLS 上下文（`rlsContext`），但必须手动应用过滤条件：

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### 创建可复用的中间件 {#creating-reusable-middleware}

为了在各个 DAL 查询中实现一致的类似插件的行为：

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## 何时使用 DAL 与 Repository {#when-to-use-dal-vs-repository}

| 场景 | Repository | 带 KyseraExecutor 的 DAL | 不带 KyseraExecutor 的 DAL |
| ---- | ---------- | ------------------------ | -------------------------- |
| 带验证的 CRUD 操作 | ✅ 更佳 | ⚠️ 需手动验证 | ⚠️ 需手动验证 |
| 复杂自定义查询 | ⚠️ 受限 | ✅ 极佳 | ✅ 极佳 |
| 多表事务 | ⚠️ 较繁琐 | ✅ 更佳 | ✅ 更佳 |
| 垂直切片架构（Vertical Slice Architecture） | ⚠️ 不太理想 | ✅ 理想 | ✅ 理想 |
| 极致类型推导 | ⚠️ 中等 | ✅ 极佳 | ✅ 极佳 |
| Tree-shaking | ⚠️ 中等 | ✅ 极佳 | ✅ 极佳 |
| 查询拦截器插件（软删除、RLS） | ✅ 原生支持 | ✅ 原生支持 | ❌ 需手动实现 |
| Repository 扩展插件（审计、时间戳） | ✅ 原生支持 | ❌ 不支持 | ❌ 不支持 |
| 基于 RLS 的多租户 | ✅ 原生支持 | ✅ 原生支持 | ⚠️ 需手动过滤 |
| 打包体积 | ~12 KB | ~7 KB | ~7 KB |

## 结合使用 DAL 和 Repository（CQRS-lite 模式） {#combining-dal-and-repository-cqrs-lite-pattern}

你可以在同一个应用中针对不同场景同时使用这两种模式。这被称为 **CQRS-lite 模式**：使用 Repository 处理写操作（命令），使用 DAL 处理读操作（查询）。

### 方式 1：共享 KyseraExecutor（推荐） {#approach-1-shared-kyseraexecutor-recommended}

为 DAL 查询和 Repository 模式共用同一个 `KyseraExecutor`。这可以确保一致的插件行为：

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### 方式 2：createORM 事务上下文（更简单） {#approach-2-createorm-transaction-context-simpler}

直接将 Repository 管理器的事务上下文同时用于 Repository 和 DAL 查询。该事务上下文是一个 `DbContext`，DAL 查询可以直接接收它：

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="共享插件上下文"}
两种方式都能确保 Repository 和 DAL 之间一致的插件行为：

- **查询拦截器**（`interceptQuery`）是共享的 —— 两种模式都会自动获得过滤条件与策略
- **Repository 扩展**（`extendRepository`）仅限 Repository 使用 —— 例如 `softDelete()` 和 `restore()` 等方法
- **事务上下文** —— 插件会自动传播到两种模式的事务查询中
  :::

**CQRS-lite 模式的优势：**

- ✅ **使用 Repository 处理写操作** —— 支持验证及扩展方法（softDelete、restore、审计）
- ✅ **使用 DAL 处理复杂读操作** —— 多表连接、聚合与自定义查询
- ✅ **共享软删除过滤** —— 两种模式之间行为一致
- ✅ **共享 RLS 策略** —— 读写操作遵循相同的安全规则
- ✅ **一致的事务处理** —— 两种模式在同一事务中无缝协作
- ✅ **类型安全的组合** —— 跨模式提供完整的 TypeScript 支持

## 完整示例 {#complete-example}

在应用启动时将现有的 Kysely 实例传入 `createDashboard` 一次。对于每个请求，传入来自认证层的数字类型用户 ID 和租户 ID。两个查询使用同一个事务，并排除已删除的行。如果用户不存在或不属于该租户，第二个查询不会执行。在销毁数据库连接池之前调用 `close`。

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## 另请参阅 {#see-also}

- [Executor API](/zh/docs/api/executor) - 插件系统与 KyseraExecutor 参考
- [Repository 与 DAL 指南](/zh/docs/guides/dal-vs-repository) - 详细对比与选型指南
- [Repository API](/zh/docs/api/repository) - Repository 模式参考
- [软删除插件](/zh/docs/plugins/soft-delete) - 软删除插件文档
- [RLS 插件](/zh/docs/plugins/rls) - 行级安全（Row-Level Security）插件文档
