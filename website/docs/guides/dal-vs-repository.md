---
title: Repository vs DAL
description: Choosing between Repository pattern and Functional DAL
---

# Repository vs Functional DAL {#repository-vs-functional-dal}

Kysera offers two approaches to data access: the **Repository pattern** (`@kysera/repository`) and the **Functional DAL** (`@kysera/dal`). This guide helps you choose the right approach for your project.

## Quick Decision Guide {#quick-decision-guide}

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

## Architecture Comparison {#architecture-comparison}

### Repository Pattern {#repository-pattern}

The Repository pattern provides an **object-oriented** data access abstraction over database tables:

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

### Functional DAL {#functional-dal}

The Functional DAL provides **composable query functions** with automatic type inference:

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

## Feature Comparison {#feature-comparison}

| Feature                          | Repository                    | Functional DAL                  |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **Paradigm**                     | Object-Oriented               | Functional                      |
| **Abstraction Level**            | High (Repository methods)     | Low (Query functions)           |
| **Type Inference**               | Explicit generics             | Automatic from queries          |
| **Query Interceptor Plugins**    | ✅ Native                     | ✅ Native (via createExecutor)  |
| **Repository Extension Plugins** | ✅ Native                     | ❌ Not supported                |
| **Validation**                   | Built-in (Zod, Valibot, etc.) | Manual                          |
| **Transaction API**              | `repo.transaction()`          | `withTransaction()`             |
| **Bundle Size**                  | ~12 KB                        | ~7 KB                           |
| **Learning Curve**               | Moderate                      | Steep                           |
| **Boilerplate**                  | More                          | Less                            |
| **Tree-Shaking**                 | Medium                        | Excellent                       |
| **Testing**                      | Mock repositories             | Mock functions/context          |
| **Plugin Support**               | Full                          | Via createExecutor              |

## Architecture Deep Dive {#architecture-deep-dive}

Understanding how plugins work with both patterns requires examining the internal architecture.

### The Plugin System Architecture {#the-plugin-system-architecture}

Kysera's plugin system has two distinct mechanisms:

1. **Query Interceptors** (`interceptQuery`) - Modify query builders before execution
2. **Repository Extensions** (`extendRepository`) - Add new methods to repositories

Both patterns support **query interceptors** through `@kysera/executor`. Only Repository supports **repository extensions**.

### Plugin Interception Model {#plugin-interception-model}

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

### How KyseraExecutor Enables DAL Plugins {#how-kyseraexecutor-enables-dal-plugins}

The `createQuery` function accepts either raw Kysely or `KyseraExecutor`:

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

`toContext` recognizes an existing `DbContext` by its `DB_CONTEXT_SYMBOL` marker and passes it through unchanged; anything else (raw Kysely or `KyseraExecutor`) is wrapped with `createContext`.

When you pass a `KyseraExecutor` to a DAL query:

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

The `KyseraExecutor` is a **Proxy** that intercepts `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL), and `mergeInto` calls, applying all plugin `interceptQuery` hooks before returning the query builder.

### The Technical Difference {#the-technical-difference}

| Aspect                    | Repository                            | DAL with createExecutor     | DAL without createExecutor  |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **Query Building**        | Via repository methods                | Direct `ctx.db.xxx()` calls | Direct `ctx.db.xxx()` calls |
| **Interception Point**    | KyseraExecutor Proxy                  | KyseraExecutor Proxy        | None                        |
| **Query Interceptors**    | ✅ Supported                          | ✅ Supported                | ❌ Not available            |
| **Repository Extensions** | ✅ Supported                          | ❌ Not available            | ❌ Not available            |
| **Method Extension**      | `extendRepository` wraps CRUD methods | N/A - no methods to wrap    | N/A - no methods to wrap    |

## Plugin System {#plugin-system}

### Plugin Architecture {#plugin-architecture}

Kysera plugins have two integration mechanisms:

1. **Query Interceptors** (`interceptQuery`) - Work with both Repository and DAL (via `KyseraExecutor`)
2. **Repository Extensions** (`extendRepository`) - Only work with Repository pattern

### How Plugins Work {#how-plugins-work}

Plugins are defined with the following interface:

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

### Plugin Behavior by Pattern {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                            | DAL with KyseraExecutor           | DAL without KyseraExecutor        |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | Auto-filters `deleted_at IS NULL` + extension methods | Auto-filters `deleted_at IS NULL` | Must filter manually              |
| **@kysera/timestamps**  | Auto-sets `created_at`/`updated_at`                   | N/A (uses `extendRepository`)     | Must set manually                 |
| **@kysera/audit**       | Auto-logs all changes + extension methods             | N/A (uses `extendRepository`)     | Must log manually                 |
| **@kysera/rls**         | Auto-filters by tenant, validates access              | Auto-filters by tenant            | Context available, manual filters |

**Key Insight:** Plugins that only use `interceptQuery` (like soft-delete filtering and RLS filtering) work with DAL when using `KyseraExecutor`. Plugins that rely on `extendRepository` (like audit's `restoreFromAudit()` method or timestamps' automatic setting) only work with Repository.

### Example: Soft Delete {#example-soft-delete}

**Repository (automatic filtering + extension methods):**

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

**DAL with createExecutor (automatic filtering only):**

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

**DAL without createExecutor (manual filtering):**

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

## RLS (Row-Level Security) Compatibility {#rls-row-level-security-compatibility}

### Repository with RLS {#repository-with-rls}

RLS works seamlessly with Repository (automatic filtering + validation):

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

### DAL with RLS (via createExecutor) {#dal-with-rls-via-createexecutor}

RLS filtering works automatically with `createExecutor`:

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

### DAL without createExecutor (manual filtering) {#dal-without-createexecutor-manual-filtering}

Without `createExecutor`, RLS context is available but filtering is manual:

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

### RLS Feature Support {#rls-feature-support}

| RLS Feature                     | Repository | DAL with createExecutor  | DAL without createExecutor |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()`         | ✅ Yes     | ✅ Yes                   | ✅ Yes                     |
| `rlsContext.getContextOrNull()` | ✅ Yes     | ✅ Yes                   | ✅ Yes                     |
| `rlsContext.asSystemAsync()`    | ✅ Yes     | ✅ Yes                   | ✅ Yes                     |
| Auto SELECT filtering           | ✅ Yes     | ✅ Yes                   | ❌ No                      |
| Auto mutation validation        | ✅ Yes     | ❌ No (extension method) | ❌ No                      |
| `repo.withoutRLS()`             | ✅ Yes     | ❌ No (extension method) | ❌ No                      |
| `repo.canAccess()`              | ✅ Yes     | ❌ No (extension method) | ❌ No                      |

## Transaction Handling {#transaction-handling}

Both patterns support transactions, but with different APIs:

### Repository Transactions {#repository-transactions}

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

### DAL Transactions {#dal-transactions}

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

## Combining Both Patterns (CQRS-lite) {#combining-both-patterns-cqrs-lite}

You can use both patterns in the same application with the **CQRS-lite** pattern via `orm.transaction()`:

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

:::tip{title="CQRS-lite Pattern"}
The `orm.transaction()` method creates a `DbContext` that works with both Repository and DAL patterns. Both share the same plugin interceptors, ensuring consistent behavior. Repository additionally gets extension methods from plugins.
:::

:::warning{title="Repositories do not auto-join transactions"}
Repositories created with `orm.createRepository()` stay bound to the base executor. Calling `userRepo.create()` directly inside `orm.transaction()` would run **outside** the transaction — the write would not roll back with it. Always rebind with `repo.withTransaction(trx)` inside the callback; the rebound repository keeps all plugins.
:::

## When to Use Each Pattern {#when-to-use-each-pattern}

### Use Repository When: {#use-repository-when}

- You need **repository extension methods** (`restoreFromAudit()`, automatic repository timestamps)
- You need **automatic validation** (Zod, Valibot, etc.) on all operations
- Your team prefers **OOP patterns**
- You want a **consistent API** across all tables
- You're building a **traditional layered architecture**
- You need both query interceptors AND extension methods from plugins

### Use DAL with createExecutor When: {#use-dal-with-createexecutor-when}

- You need **query interceptor plugins** (soft-delete filtering, RLS filtering)
- You need **complex, custom queries** beyond CRUD
- You prefer **functional programming** patterns
- You want **maximum type inference** from queries
- **Bundle size** is critical (7 KB vs 12 KB for repository)
- You're using **Vertical Slice Architecture**
- You want queries **colocated** with feature code
- You don't need repository extension methods

### Use DAL without createExecutor When: {#use-dal-without-createexecutor-when}

- You don't need any plugins
- You want **minimal overhead** and direct Kysely access
- You're building simple CRUD operations
- Plugin functionality can be implemented manually when needed

### Use Both When: {#use-both-when}

- Repository for **write operations** with full plugin support (create, update, delete)
- DAL for **complex read operations** (reports, analytics, aggregations)
- You want to share plugins via `createExecutor` across both patterns
- Different teams have different preferences
- Migrating from one pattern to another incrementally

## Migration Guide {#migration-guide}

### From Repository to DAL {#from-repository-to-dal}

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

### From DAL to Repository {#from-dal-to-repository}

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

## Best Practices {#best-practices}

### For Repository {#for-repository}

1. **Keep repositories thin** - data access only, no business logic
2. **Use factory pattern** for dependency injection
3. **Define clear schemas** for create/update operations
4. **Don't order plugins manually** - execution order comes from plugin `priority` (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), not from array order

### For DAL {#for-dal}

1. **Create reusable query functions** for common operations
2. **Use composition utilities** (`compose`, `parallel`, `chain`)
3. **Create middleware helpers** for cross-cutting concerns
4. **Use `createTransactionalQuery`** for operations that require transactions

### For Both {#for-both}

1. **Choose one pattern as primary** to avoid confusion
2. **Document your choice** in the project README
3. **Be consistent** within each module/feature
4. **Test thoroughly** - both patterns have different testing approaches

## See Also {#see-also}

- [Repository API](/docs/api/repository) - Repository pattern reference
- [DAL API](/docs/api/dal) - Functional DAL reference
- [Plugins Overview](/docs/plugins/overview) - Plugin system architecture
- [RLS Plugin](/docs/plugins/rls) - Row-Level Security
- [Best Practices](/docs/guides/best-practices) - Production patterns
