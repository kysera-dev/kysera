---
title: Transactions
description: Comprehensive transaction management in Kysera
---

# Transactions {#transactions}

Kysera provides **three transaction patterns** for different use cases, built on top of the **@kysera/executor** foundation layer. This ensures plugins automatically work in transactions through consistent plugin propagation.

## Transaction Patterns Overview {#transaction-patterns-overview}

| Pattern | Package | Best For | Savepoints | Plugins |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Functional queries, nested transactions | ✅ Yes | ✅ Yes |
| **Repository ORM `transaction()`** | `@kysera/repository` | Multiple repositories, complex flows | ✅ Yes (via DAL) | ✅ Yes |
| **Base Repository `transaction()`** | `@kysera/repository` | Single repository operations | ✅ Yes (via DAL) | ✅ Yes (via DAL) |

:::tip{title="Recommendation"}
Use **Pattern 1** (DAL `withTransaction`) or **Pattern 2** (ORM `transaction()`) for most use cases. They provide savepoint support, plugin propagation, and better composability.
:::

## Pattern 1: DAL `withTransaction` (Recommended) {#pattern-1-dal-withtransaction-recommended}

**Primary transaction API with savepoint support and plugin propagation.**

### Use When {#use-when}

- Working with functional DAL queries
- Need nested transactions (automatic savepoints)
- Need plugin filters in transactions
- Maximum flexibility and control required

### Features {#features}

✅ Automatic savepoint handling for nested calls
✅ Plugin interception preserved
✅ Works with `KyseraExecutor`
✅ Isolation level control
✅ Error rollback with optional propagation

### Basic Example {#basic-example}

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

### Nested Transactions with Savepoints {#nested-transactions-with-savepoints}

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

### With Isolation Level {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Available isolation levels:**
- `read uncommitted`
- `read committed` (default for most databases)
- `repeatable read`
- `serializable`

## Pattern 2: Repository ORM `transaction()` (Recommended for Repository Pattern) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**High-level transaction API for working with multiple repositories.**

### Use When {#use-when-1}

- Using Repository pattern (`createORM`)
- Need to coordinate multiple repositories
- Want clean repository API (no executor passing)
- Need plugins with repositories

### Features {#features-1}

✅ Internally uses `withTransaction` (savepoints + plugins)
✅ Clean API - no executor passing
✅ Works with plugin-extended repositories
✅ Type-safe context propagation

### Example {#example}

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

:::warning{title="Repositories do not auto-join transactions"}
Repositories created with `orm.createRepository()` stay bound to the base executor. Calling `userRepo.create()` directly inside `orm.transaction()` would run **outside** the transaction — the write would not roll back with it. Always rebind with `repo.withTransaction(trx)` inside the callback; the rebound repository keeps all plugins.
:::

### CQRS-lite Pattern {#cqrs-lite-pattern}

Combine Repository (writes) with DAL (complex reads) in the same transaction:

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

## Pattern 3: Base Repository `transaction()` (Simple Single-Repo Cases) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Convenient transaction API for single repository operations. Internally delegates to DAL's `withTransaction`.**

### Use When {#use-when-2}

- Single repository operations
- Need simple, clean API
- Want automatic savepoint and plugin support

### Features {#features-2}

✅ Savepoint support (via DAL delegation)
✅ Plugin propagation (via DAL delegation)
✅ Simple callback interface

:::info{title="Implementation Detail"}
As of v0.7.3, `BaseRepository.transaction()` delegates to `@kysera/dal`'s `withTransaction()` internally, providing full savepoint and plugin support. The callback receives a raw `Transaction<DB>` for backward compatibility.
:::

### Example {#example-1}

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

### When to Use Pattern 1/2 Instead {#when-to-use-pattern-12-instead}

Use Pattern 1 (DAL) or Pattern 2 (ORM) when you need:

- To coordinate multiple repositories in one transaction
- Access to the full `DbContext` with metadata
- Explicit control over isolation levels

## The Executor Pattern {#the-executor-pattern}

The key to Kysera's transaction support is the `Executor` type:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

This allows repository factories to work with both normal database instances and transactions:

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

## Repository Transaction Methods {#repository-transaction-methods}

### Method 1: Repository Bundles {#method-1-repository-bundles}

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

### Method 2: ContextAwareRepository Pattern {#method-2-contextawarerepository-pattern}

The cleanest approach using the `ContextAwareRepository` abstract class:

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

**Benefits:**
- No `executor` parameter in every method
- Type-safe: `withExecutor()` returns same type
- Custom properties preserved

## Nested Transactions and Savepoints {#nested-transactions-and-savepoints}

### Automatic Savepoints (Pattern 1 & 2) {#automatic-savepoints-pattern-1--2}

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

### Pattern 3 Also Supports Savepoints {#pattern-3-also-supports-savepoints}

`transaction` delegates to DAL's `withTransaction`. Bind the repository to the outer transaction before nesting. Calling `transaction` again on the original repository opens an independent transaction. If a nested call fails, the exception propagates. Catch a recoverable error inside the outer callback only after the savepoint rollback succeeds.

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

### Savepoint Validation {#savepoint-validation}

- Savepoint names are generated as `kysera_sp_<N>`, where `N` comes from a process-global monotonic counter in `@kysera/dal` — unique across nesting levels by construction
- `@kysera/dal` validates that the counter is a positive integer before building the savepoint name, and throws a descriptive error otherwise
- Rollback errors are logged with full context for debugging

### Dialect-Specific Savepoint Syntax {#dialect-specific-savepoint-syntax}

Only MSSQL uses a different syntax — PostgreSQL, MySQL, and SQLite all get identical statements:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera handles these differences automatically based on the dialect.

## Plugin Behavior in Transactions {#plugin-behavior-in-transactions}

### With `withTransaction` or ORM `transaction()` {#with-withtransaction-or-orm-transaction}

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

### With Base Repository `transaction()` {#with-base-repository-transaction}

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

## Transaction Escape Hatch {#transaction-escape-hatch}

Sometimes you need to bypass plugin interception in a transaction:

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

**When to use `getRawDb()`:**
- Admin operations that need to see all data (including soft-deleted)
- Debugging and data migration scripts
- Audit queries that need complete data visibility

## Transaction Best Practices {#transaction-best-practices}

### 1. Keep Transactions Short {#1-keep-transactions-short}

Minimize transaction duration to avoid lock contention:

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

### 2. Don't Mix Executors {#2-dont-mix-executors}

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

### 3. Handle Rollbacks Explicitly {#3-handle-rollbacks-explicitly}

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

### 4. Use Isolation Levels Appropriately {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Handle Nested Errors Explicitly {#5-handle-nested-errors-explicitly}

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

### 6. Avoid Mixing Patterns {#6-avoid-mixing-patterns}

Pick one pattern per transaction scope:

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

## Transaction Context Management {#transaction-context-management}

When using DAL or ORM patterns, the transaction context (`DbContext`) carries the database executor and transaction state:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

This allows you to:
- Pass transaction state through functional DAL queries
- Maintain plugin interception across nested calls

The shape is fixed and readonly — `DbContext` does not carry custom metadata. For per-query plugin options use `withPluginMetadata()` from `@kysera/executor`; for user/tenant context use the RLS context (`rlsContext` from `@kysera/rls`).

## Error Handling and Rollbacks {#error-handling-and-rollbacks}

### Automatic Rollback {#automatic-rollback}

All transaction patterns automatically roll back on errors:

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

### Partial Rollback with Savepoints {#partial-rollback-with-savepoints}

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

## Dialect-Specific Considerations {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Full support for all isolation levels
- Excellent savepoint support
- `SERIALIZABLE` isolation uses SSI (Serializable Snapshot Isolation)
- Can handle high concurrency well

### MySQL {#mysql}

- InnoDB engine required for transactions
- `READ UNCOMMITTED` and `SERIALIZABLE` behave differently than PostgreSQL
- Savepoints supported in InnoDB
- MyISAM engine does NOT support transactions

### SQLite {#sqlite}

- Limited isolation level support (only `SERIALIZABLE` and `READ UNCOMMITTED`)
- Savepoints fully supported
- Single-writer model (concurrent reads, exclusive writes)
- Consider WAL mode for better concurrency

### MSSQL (SQL Server) {#mssql-sql-server}

- Full transaction support with all isolation levels
- Uses `SAVE TRANSACTION` instead of `SAVEPOINT`
- Supports snapshot isolation (similar to PostgreSQL's MVCC)
- Excellent support for complex nested transactions

## Testing with Transactions {#testing-with-transactions}

Use transaction rollback for fast, isolated tests:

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

## When to Use Each Pattern {#when-to-use-each-pattern}

### Use DAL `withTransaction` if: {#use-dal-withtransaction-if}

✅ Working primarily with functional queries
✅ Need nested transaction control
✅ Maximum flexibility required
✅ Building custom transaction workflows

### Use ORM `transaction()` if: {#use-orm-transaction-if}

✅ Using Repository pattern extensively
✅ Coordinating multiple repositories
✅ Want clean, high-level API
✅ Need plugins with repositories

### Use Base Repository `transaction()` if: {#use-base-repository-transaction-if}

✅ Single repository, simple operation
✅ Want automatic plugin propagation (delegates to DAL internally)
✅ Want savepoint support (via DAL delegation)
✅ Isolated, self-contained work

## Migration Guide {#migration-guide}

### From Base Repository Pattern to DAL Pattern {#from-base-repository-pattern-to-dal-pattern}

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

This change adds:
- ✅ Savepoint support for nested calls
- ✅ Plugin propagation
- ✅ Consistent with DAL/ORM patterns

### Breaking Change Considerations {#breaking-change-considerations}

The signature change from `Transaction<DB>` to `DbContext<DB>` is minimal:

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

Add `ctx.db.` prefix to transaction references - that's it!

## Additional Resources {#additional-resources}

For detailed implementation examples, see:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Nested: `packages/testing/test/transaction.test.ts`

For issues or discussions, visit the [Kysera GitHub repository](https://github.com/kysera-dev/kysera).
