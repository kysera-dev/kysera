---
title: Troubleshooting & FAQ
description: Common issues, solutions, and frequently asked questions for Kysera
---

# Troubleshooting & FAQ {#troubleshooting-faq}

This guide covers common issues you might encounter when using Kysera and provides solutions and workarounds.

## Troubleshooting {#troubleshooting}

### Common Errors {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Cause:** Microsoft SQL Server requires an `ORDER BY` clause when using offset pagination.

**Solution:** Always include `.orderBy()` before calling pagination methods:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

When using pagination helpers:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### "Invalid pagination cursor" errors {#invalid-pagination-cursor-errors}

**Cause:** The cursor is from a different query or has been corrupted/tampered with.

**Solution:** Ensure the cursor matches the columns specified in `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Important:** Cursors are query-specific and cannot be reused across different queries or column orders.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Cause:** Missing dependency. The executor package is required for plugin functionality.

**Solution:** Install the executor package:

```bash
pnpm add @kysera/executor
```

Ensure all packages are updated:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Plugin not intercepting queries {#plugin-not-intercepting-queries}

**Cause:** Using raw Kysely instance instead of the executor.

**Solution:** Create and use an executor with your plugins:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

For Repository pattern:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

For DAL pattern:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Type errors with dialect-specific code {#type-errors-with-dialect-specific-code}

**Cause:** Boolean and data type handling differs between databases.

**Solution:** Use dialect-specific values or utilities:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Connection timeout with MSSQL {#connection-timeout-with-mssql}

**Cause:** Database doesn't exist, incorrect connection string, or network issues.

**Solution:** Verify your Tedious configuration and database exists:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Create the database if it doesn't exist:

```sql
CREATE DATABASE kysera_test;
```

---

### Performance Issues {#performance-issues}

#### Slow offset pagination on large datasets {#slow-offset-pagination-on-large-datasets}

**Problem:** Offset pagination becomes slower as the offset increases because the database must scan and skip rows.

**Solution:** Use cursor-based pagination for large datasets:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark:** Cursor pagination maintains ~1-2ms query time regardless of position, while offset pagination can degrade to 100ms+ on large offsets.

---

#### Memory issues with large result sets {#memory-issues-with-large-result-sets}

**Problem:** Loading thousands of rows into memory causes out-of-memory errors.

**Solution:** Use Kysely's native streaming or limit page sizes:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Note:** Kysera does not provide a separate `executeStream` utility. Use Kysely's built-in `.stream()` method directly for streaming large datasets.

---

#### Slow queries with plugins {#slow-queries-with-plugins}

**Problem:** Multiple plugins chained together slow down queries.

**Solution:** Plugin execution order is fixed by `priority` (higher runs first: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — the order of the array you pass does not matter. Optimize by:

1. Using database indexes on plugin-filtered columns
2. Profiling with `withDebug` from `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### General Questions {#general-questions}

#### Q: Can I use Kysera without the executor? {#q-can-i-use-kysera-without-the-executor}

**A:** Yes, but plugins won't intercept queries. The core utilities (pagination, error parsing, logging) work with raw Kysely:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

For full plugin functionality (soft-delete, RLS, audit, etc.), use `createExecutor()`.

---

#### Q: Which databases are supported? {#q-which-databases-are-supported}

**A:** Kysera supports all databases that Kysely supports:

| Database           | Tested | Notes                          |
| ------------------ | ------ | ------------------------------ |
| PostgreSQL         | ✅     | Primary development target     |
| MySQL              | ✅     | Full support                   |
| SQLite             | ✅     | Boolean values use 1/0         |
| MSSQL (SQL Server) | ✅     | Requires ORDER BY for OFFSET   |
| PlanetScale        | ⚠️     | MySQL-compatible               |
| CockroachDB        | ⚠️     | PostgreSQL-compatible          |
| Oracle             | ❓     | Untested, should work via Kysely |

---

#### Q: How do I handle different boolean types across databases? {#q-how-do-i-handle-different-boolean-types-across-databases}

**A:** Use dialect-specific values or create abstraction utilities:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### Q: Can I use multiple plugins together? {#q-can-i-use-multiple-plugins-together}

**A:** Yes, pass an array to `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Note that `timestampsPlugin` and `auditPlugin` work through `extendRepository` only — they do nothing on direct executor or DAL queries. To get automatic timestamps and audit logging, use `createORM()` and repositories created with `orm.createRepository()`.

Array order does not matter: execution order is resolved from each plugin's `priority` (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### Q: How do I run tests against multiple databases? {#q-how-do-i-run-tests-against-multiple-databases}

Run these commands at the root of the Kysera checkout with a local Docker
engine and Compose. The preview lists the steps without contacting Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

The `test:docker` script invokes `xec test-docker`. It starts a disposable
PostgreSQL and MySQL project, waits for readiness, runs the serialized
suite and cleans up. The `--mssql` option adds experimental SQL Server.
See [Docker setup](/docs/guides/multi-database#docker-setup) for details.

For existing dedicated test services, set their hosts and ports first.
Use `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
to select PostgreSQL and disable discovery of the other network services.
An unset flag can trigger a local port probe.

In a separate application suite, use explicit opt-in flags for each
service.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### Q: What's the maximum page size? {#q-whats-the-maximum-page-size}

**A:** The maximum is **10,000 items per page**. Higher limits are clamped internally — the cap is module-private, so it cannot be imported or configured:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Why this limit?**

- Prevents accidental memory issues
- Protects database from expensive queries
- Encourages cursor pagination for large datasets

**To override (not recommended):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Repository & DAL Questions {#repository--dal-questions}

#### Q: Should I use Repository or DAL? {#q-should-i-use-repository-or-dal}

**A:** Use both together (CQRS-lite pattern):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Use Repository when:**
- CRUD operations
- Zod validation needed
- Type-safe mutations
- Working with single entities

**Use DAL when:**
- Complex joins
- Aggregations
- Custom queries
- Read-only operations

---

#### Q: How do I share plugins between Repository and DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**A:** The executor enables plugin sharing:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### Q: Can I disable plugins for specific queries? {#q-can-i-disable-plugins-for-specific-queries}

**A:** Yes — bypass all plugins with the raw Kysely instance, or opt out of a single plugin's behavior with per-query metadata:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Alternatively, use per-query plugin metadata — soft-delete skips its filter when `includeDeleted` is set:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Plugin Questions {#plugin-questions}

#### Q: How do I create custom plugins? {#q-how-do-i-create-custom-plugins}

**A:** Implement the `Plugin` interface from `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera plugins intercept **query builders** (`interceptQuery`), not query ASTs. A `transformQuery` hook belongs to Kysely's own `KyselyPlugin` API — if you need AST-level transforms, write a Kysely plugin and attach it with `db.withPlugin()`.

See existing plugins for examples:
- `@kysera/soft-delete` - Simple WHERE clause injection
- `@kysera/rls` - Tenant-based filtering
- `@kysera/audit` - Repository extension methods (audit logging + restore)

---

#### Q: Do plugins work with transactions? {#q-do-plugins-work-with-transactions}

**A:** Yes, plugins are preserved in transactions:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

For Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Additional Resources {#additional-resources}

- [Core Concepts](/docs/core-concepts/overview)
- [Pagination Guide](/docs/guides/pagination)
- [Error Handling Guide](/docs/core-concepts/error-handling)
- [Plugin Development](/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Still having issues?** [Open an issue on GitHub](https://github.com/kysera-dev/kysera/issues/new) with:
- Kysera version (`@kysera/core`, `@kysera/executor`, etc.)
- Database type and version
- Minimal reproduction code
- Error messages and stack traces
