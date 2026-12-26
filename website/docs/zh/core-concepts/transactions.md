---
title: "事务"
description: "Kysera 中全面的事务管理"
slug: "/zh/docs/core-concepts/transactions"
locale: "zh"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# 事务 {#transactions}

Kysera 基于 **@kysera/executor** 基础层为不同使用场景提供了**三种事务模式**。这确保了插件能够通过一致的插件传播机制在事务中自动生效。

## 事务模式概览 {#transaction-patterns-overview}

| 模式 | 包 | 最适用场景 | 保存点（Savepoints） | 插件 |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | 函数式查询、嵌套事务 | ✅ 支持 | ✅ 支持 |
| **Repository ORM `transaction()`** | `@kysera/repository` | 多 Repository 协作、复杂流程 | ✅ 支持（通过 DAL） | ✅ 支持 |
| **Base Repository `transaction()`** | `@kysera/repository` | 单 Repository 操作 | ✅ 支持（通过 DAL） | ✅ 支持（通过 DAL） |

:::tip{title="建议"}
对于大多数场景，建议使用**模式 1**（DAL `withTransaction`）或**模式 2**（ORM `transaction()`）。它们提供保存点支持、插件传播以及更好的可组合性。
:::

## 模式 1：DAL `withTransaction`（推荐） {#pattern-1-dal-withtransaction-recommended}

**支持保存点和插件传播的主要事务 API。**

### 适用场景 {#use-when}

- 使用函数式 DAL 查询
- 需要嵌套事务（自动保存点）
- 需要在事务中使用插件过滤器
- 需要最大的灵活性与控制力

### 特性 {#features}

✅ 自动处理嵌套调用的保存点
✅ 保留插件拦截机制
✅ 支持 `KyseraExecutor`
✅ 隔离级别控制
✅ 错误自动回滚并支持可选的错误传播

### 基础示例 {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### 使用保存点的嵌套事务 {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### 指定隔离级别 {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**可用的隔离级别：**
- `read uncommitted`
- `read committed`（大多数数据库的默认级别）
- `repeatable read`
- `serializable`

## 模式 2：Repository ORM `transaction()`（Repository 模式推荐） {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**用于同时操作多个 Repository 的高级事务 API。**

### 适用场景 {#use-when-1}

- 使用 Repository 模式（`createORM`）
- 需要协调多个 Repository
- 希望使用简洁的 Repository API（无需传递 executor）
- 需要将插件与 Repository 结合使用

### 特性 {#features-1}

✅ 内部使用 `withTransaction`（支持保存点 + 插件）
✅ 简洁的 API — 无需传递 executor
✅ 支持经插件扩展的 Repository
✅ 类型安全的上下文传播

### 示例 {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repository 不会自动加入事务"}
通过 `orm.createRepository()` 创建的 Repository 会继续绑定到基础 executor。在 `orm.transaction()` 内部直接调用 `userRepo.create()` 将在事务**外部**运行 — 该写入操作不会随事务一起回滚。请务必在回调内部使用 `repo.withTransaction(trx)` 重新绑定；重新绑定后的 Repository 会保留所有插件。
:::

### 轻量级 CQRS（CQRS-lite）模式 {#cqrs-lite-pattern}

在同一个事务中结合 Repository（写操作）与 DAL（复杂读操作）：

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## 模式 3：Base Repository `transaction()`（简单的单 Repository 场景） {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**适用于单个 Repository 操作的便捷事务 API。内部委托给 DAL 的 `withTransaction`。**

### 适用场景 {#use-when-2}

- 单个 Repository 的操作
- 需要简单、干净的 API
- 希望自动获得保存点和插件支持

### 特性 {#features-2}

✅ 支持保存点（通过委托给 DAL）
✅ 支持插件传播（通过委托给 DAL）
✅ 简洁的回调接口

:::info{title="实现细节"}
自 v0.7.3 起，`BaseRepository.transaction()` 内部委托给 `@kysera/dal` 的 `withTransaction()`，提供完整的保存点和插件支持。为保持向后兼容，回调接收的是原始的 `Transaction<DB>`。
:::

### 示例 {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### 何时应改用模式 1 / 模式 2 {#when-to-use-pattern-12-instead}

当你需要以下能力时，请使用模式 1（DAL）或模式 2（ORM）：

- 在同一个事务中协调多个 Repository
- 访问包含元数据的完整 `DbContext`
- 显式控制事务隔离级别

## Executor 模式 {#the-executor-pattern}

Kysera 事务支持的核心在于 `Executor` 类型：

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

这使得 Repository 工厂能够同时兼容普通数据库实例和事务实例：

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Repository 事务方法 {#repository-transaction-methods}

### 方法 1：Repository 组合包（Repository Bundles） {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### 方法 2：ContextAwareRepository 模式 {#method-2-contextawarerepository-pattern}

使用 `ContextAwareRepository` 抽象类是最简洁的方式：

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**优势：**
- 无需在每个方法中传入 `executor` 参数
- 类型安全：`withExecutor()` 返回相同的类型
- 保留自定义属性

## 嵌套事务与保存点 {#nested-transactions-and-savepoints}

### 自动保存点（模式 1 与模式 2） {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### 模式 3 同样支持保存点 {#pattern-3-also-supports-savepoints}

`transaction` 会委托给 DAL 的 `withTransaction`。在嵌套之前，请先将 Repository 绑定到外层事务。直接在原始 Repository 上再次调用 `transaction` 会开启一个独立的事务。如果嵌套调用失败，异常会向外传播；仅应在保存点回滚成功之后，才在外层回调中捕获可恢复的错误。

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### 保存点校验 {#savepoint-validation}

- 保存点名称按 `kysera_sp_<N>` 格式生成，其中 `N` 来自 `@kysera/dal` 中的进程全局单调递增计数器 — 在结构上保证了跨嵌套层级的唯一性
- `@kysera/dal` 在构造保存点名称前会校验该计数器是否为正整数，否则会抛出描述性错误
- 回滚错误会附带完整上下文记录到日志，以便调试

### 方言特定的保存点语法 {#dialect-specific-savepoint-syntax}

只有 MSSQL 使用不同的语法 — PostgreSQL、MySQL 和 SQLite 使用完全相同的语句：

**PostgreSQL / MySQL / SQLite：**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server)：**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera 会根据数据库方言自动处理这些差异。

## 事务中的插件行为 {#plugin-behavior-in-transactions}

### 使用 `withTransaction` 或 ORM `transaction()` {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### 使用 Base Repository `transaction()` {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## 事务逃生舱 {#transaction-escape-hatch}

有时你可能需要在事务中绕过插件拦截：

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**何时使用 `getRawDb()`：**
- 需要查看所有数据（包括软删除记录）的管理员操作
- 调试和数据迁移脚本
- 需要完整数据可见性的审计查询

## 事务最佳实践 {#transaction-best-practices}

### 1. 保持事务简短 {#1-keep-transactions-short}

尽量缩短事务持续时间，以避免锁争用：

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. 不要混用 Executor {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. 显式处理回滚 {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. 合理使用隔离级别 {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. 显式处理嵌套错误 {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. 避免混用多种模式 {#6-avoid-mixing-patterns}

每个事务作用域只选择一种模式：

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## 事务上下文管理 {#transaction-context-management}

使用 DAL 或 ORM 模式时，事务上下文（`DbContext`）会携带数据库 executor 与事务状态：

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

这使你能够：
- 在函数式 DAL 查询间传递事务状态
- 在嵌套调用中保持插件拦截行为

其结构是固定且只读的 — `DbContext` 不携带自定义元数据。若需按查询传递插件选项，请使用 `@kysera/executor` 中的 `withPluginMetadata()`；若需用户/租户上下文，请使用 RLS 上下文（`@kysera/rls` 中的 `rlsContext`）。

## 错误处理与回滚 {#error-handling-and-rollbacks}

### 自动回滚 {#automatic-rollback}

所有事务模式在发生错误时都会自动回滚：

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### 使用保存点进行部分回滚 {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## 方言特定注意事项 {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- 完整支持所有隔离级别
- 优秀的保存点支持
- `SERIALIZABLE` 隔离级别使用 SSI（可序列化快照隔离，Serializable Snapshot Isolation）
- 能够很好地处理高并发

### MySQL {#mysql}

- 需要使用 InnoDB 存储引擎以支持事务
- `READ UNCOMMITTED` 和 `SERIALIZABLE` 的行为与 PostgreSQL 不同
- InnoDB 支持保存点
- MyISAM 引擎**不支持**事务

### SQLite {#sqlite}

- 隔离级别支持有限（仅支持 `SERIALIZABLE` 和 `READ UNCOMMITTED`）
- 完全支持保存点
- 单写者模型（并发读、独占写）
- 建议启用 WAL 模式以获得更好的并发性能

### MSSQL (SQL Server) {#mssql-sql-server}

- 完整支持事务及所有隔离级别
- 使用 `SAVE TRANSACTION` 替代 `SAVEPOINT`
- 支持快照隔离（类似于 PostgreSQL 的 MVCC）
- 对复杂嵌套事务有极佳的支持

## 在测试中使用事务 {#testing-with-transactions}

利用事务回滚实现快速、隔离的测试：

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## 如何选择模式 {#when-to-use-each-pattern}

### 符合以下情况时使用 DAL `withTransaction`： {#use-dal-withtransaction-if}

✅ 主要使用函数式查询
✅ 需要嵌套事务控制
✅ 需要最大的灵活性
✅ 构建自定义的事务工作流

### 符合以下情况时使用 ORM `transaction()`： {#use-orm-transaction-if}

✅ 广泛使用 Repository 模式
✅ 需要协调多个 Repository
✅ 希望使用简洁的高级 API
✅ 需要将插件与 Repository 结合使用

### 符合以下情况时使用 Base Repository `transaction()`： {#use-base-repository-transaction-if}

✅ 单个 Repository 的简单操作
✅ 希望自动获得插件传播（内部委托给 DAL）
✅ 希望获得保存点支持（通过委托给 DAL）
✅ 独立、自包含的逻辑单元

## 迁移指南 {#migration-guide}

### 从 Base Repository 模式迁移到 DAL 模式 {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

这项改动带来了以下能力：
- ✅ 嵌套调用的保存点支持
- ✅ 插件传播
- ✅ 与 DAL/ORM 模式保持一致

### 破坏性变更注意事项 {#breaking-change-considerations}

从 `Transaction<DB>` 到 `DbContext<DB>` 的签名变更非常小：

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

只需为事务引用加上 `ctx.db.` 前缀即可！

## 更多资源 {#additional-resources}

如需查看详细实现示例，请参考：
- DAL：`packages/dal/test/transaction.test.ts`
- Repository：`packages/repository/test/orm.test.ts`
- 嵌套事务：`packages/testing/test/transaction.test.ts`

如有问题或讨论，请访问 [Kysera GitHub 仓库](https://github.com/kysera-dev/kysera)。
