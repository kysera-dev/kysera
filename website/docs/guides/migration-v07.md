---
title: Migration Guide v0.6 → v0.7
description: Upgrading from Kysera v0.6 to v0.7
---

# Migration Guide: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

This guide covers migrating from Kysera v0.6 to v0.7, which introduces the **Unified Execution Layer** - a significant architectural improvement that enables plugins to work seamlessly with both Repository and DAL patterns.

## Overview {#overview}

**Version 0.7** is a major release that introduces:

- **@kysera/executor** - New foundation package for plugin-aware query execution
- **Unified Plugin System** - Plugins now work with both Repository and DAL patterns
- **MSSQL (SQL Server) Support** - Full support for Microsoft SQL Server
- **Dialect-Aware Pagination** - Optimized pagination for each database dialect
- **Improved Plugin Architecture** - Better performance and flexibility

:::tip{title="No Breaking Changes for Most Users"}
If you're using Repository or DAL without plugins, **no code changes are required**. The v0.7 API is backward compatible. This guide focuses on users who want to leverage the new plugin capabilities.
:::

## What's New in v0.7 {#whats-new-in-v07}

### 1. Unified Execution Layer (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

The biggest change in v0.7 is the introduction of `@kysera/executor`, a new foundation package that sits between Kysely and your data access layer:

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

In v0.6 each pattern talked to Kysely directly, so plugin behavior lived (and stopped) inside Repository. In v0.7 both patterns share one executor, which applies the same plugin interception to every query regardless of which pattern issued it.

**Key Benefits:**

- **Single Plugin System** - Write plugins once, use with both Repository and DAL
- **Zero Overhead** - No performance penalty when plugins aren't active
- **Type Safety** - Full TypeScript support with Kysely types preserved
- **Transaction Propagation** - Plugins automatically work in transactions

### 2. Plugin System Improvements {#2-plugin-system-improvements}

**v0.6 Plugin Architecture:**
- Query interceptors only worked with Repository pattern
- DAL had no plugin support
- Each pattern had its own plugin loading mechanism

**v0.7 Plugin Architecture:**
- `createExecutor` provides unified plugin interception
- Both Repository and DAL can use query interceptor plugins
- Repository additionally supports extension plugins (restore(), softDelete(), etc.)
- Consistent plugin behavior across all patterns

### 3. MSSQL (SQL Server) Support {#3-mssql-sql-server-support}

Full support for Microsoft SQL Server has been added:

- MSSQL-specific pagination using `OFFSET/FETCH NEXT`
- Cursor pagination with `TOP` clause optimization
- Proper dialect detection and SQL generation
- All pagination functions accept optional `dialect: 'mssql'` parameter

### 4. Dialect-Aware Pagination {#4-dialect-aware-pagination}

Pagination functions are now optimized for each database:

| Database   | Offset Pagination     | Cursor Pagination          |
| ---------- | --------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | Standard WHERE clauses     |
| MySQL      | `LIMIT/OFFSET`        | Standard WHERE clauses     |
| SQLite     | `LIMIT/OFFSET`        | Standard WHERE clauses     |
| MSSQL      | `OFFSET/FETCH NEXT`   | `TOP` clause               |

## Breaking Changes {#breaking-changes}

:::warning{title="Breaking Changes"}
While v0.7 is mostly backward compatible, there are a few breaking changes to be aware of.
:::

### 1. Package Dependencies {#1-package-dependencies}

`@kysera/executor` is now the foundation of the plugin system:

- `@kysera/repository` and `@kysera/dal` include it as a **regular dependency** — it is installed automatically with them
- Plugin packages (`@kysera/soft-delete`, `@kysera/rls`, etc.) declare it as a **peer dependency**

**Action Required:** Add `@kysera/executor` explicitly only if you import from it directly (e.g. `createExecutor`), or if your package manager does not auto-install peer dependencies:

```bash
pnpm add @kysera/executor
```

### 2. Plugin Architecture Changes {#2-plugin-architecture-changes}

**v0.6:** Plugins were directly passed to `createORM()` or repository factories.

**v0.7:** Plugins are loaded via `createExecutor()` first, then the executor is passed to `createORM()`.

**Before (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**After (v0.7):**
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

:::tip{title="Simplified API"}
Actually, in v0.7, `createORM()` still accepts plugins for convenience! Both approaches work:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Use **Approach 2** if you're using both Repository and DAL patterns with shared plugins.
:::

### 3. DAL Plugin Support {#3-dal-plugin-support}

**v0.6:** DAL queries had **no plugin support**. All filtering was manual.

**v0.7:** DAL queries support plugins via `createExecutor()`.

**Before (v0.6) - Manual Filtering:**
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

**After (v0.7) - Automatic Filtering:**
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

### 4. MSSQL Pagination Requires ORDER BY {#4-mssql-pagination-requires-order-by}

MSSQL's `OFFSET/FETCH NEXT` syntax **requires** an `ORDER BY` clause:

**Before (v0.6) - May Work Without ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**After (v0.7) - MSSQL Requires ORDER BY:**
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

:::tip{title="Specifying the Dialect"}
The `dialect` parameter is **not** auto-detected — `paginate` and `paginateCursor` emit standard `LIMIT/OFFSET` SQL unless you pass it. PostgreSQL, MySQL, and SQLite work without it; on MSSQL you must pass `dialect: 'mssql'`. To derive it at runtime, use `detectDialect(db)` from `@kysera/core`.
:::

## Migration Steps {#migration-steps}

### Step 1: Update Dependencies {#step-1-update-dependencies}

Update all Kysera packages to v0.7.x:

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

**New in v0.7:**
- `@kysera/executor` is now required if using plugins

### Step 2: Update Imports {#step-2-update-imports}

No import changes are needed for basic usage. If you're using plugins, you may want to import `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Step 3: Update Repository Pattern (If Using Plugins) {#step-3-update-repository-pattern-if-using-plugins}

If you're using the Repository pattern with plugins:

**Before (v0.6):**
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

**After (v0.7) - Option 1 (Backward Compatible):**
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

**After (v0.7) - Option 2 (Recommended for DAL + Repository):**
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

**Why Option 2?** If you're using both Repository and DAL patterns, Option 2 allows you to **share the same executor and plugins** across both patterns.

### Step 4: Update DAL Pattern (NEW Plugin Support) {#step-4-update-dal-pattern-new-plugin-support}

The DAL pattern now supports plugins via `createExecutor`:

**Before (v0.6) - No Plugins:**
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

**After (v0.7) - With Plugins:**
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

**Transactions Also Work:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Step 5: Update Pagination for MSSQL (If Applicable) {#step-5-update-pagination-for-mssql-if-applicable}

If you're using MSSQL, ensure all offset pagination queries include an `ORDER BY` clause:

**Before (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**After (v0.7) - MSSQL Requires ORDER BY:**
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

**Cursor Pagination (MSSQL Optimized):**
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

### Step 6: Update Tests {#step-6-update-tests}

If you're testing with plugins, update your test setup:

**Before (v0.6):**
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

**After (v0.7):**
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

:::tip{title="Resource Cleanup"}
Always call `destroyExecutor(executor)` in tests or during application shutdown to clean up plugin resources (connections, timers, etc.). `executor.destroy()` only destroys the underlying Kysely instance — it does **not** run plugin `onDestroy` hooks.
:::

## New Features in v0.7 {#new-features-in-v07}

### 1. CQRS-lite Pattern (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

You can now use both Repository and DAL patterns in the same application with **shared plugins**:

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

**Benefits:**
- Repository for writes (with extension methods like `softDelete()`, `restore()`)
- DAL for complex reads (better type inference, lower overhead)
- Shared plugins across both patterns
- Single transaction spanning both patterns

### 2. Executor Configuration {#2-executor-configuration}

Configure plugin behavior at runtime:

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

### 3. Plugin Lifecycle Hooks {#3-plugin-lifecycle-hooks}

Plugins now support `onInit` and `onDestroy` lifecycle hooks:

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

### 4. Plugin Validation {#4-plugin-validation}

Automatic plugin validation detects conflicts and missing dependencies:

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

**Validation Checks:**
- Duplicate plugin names
- Missing dependencies
- Conflicting plugins
- Circular dependencies

### 5. Raw Database Access {#5-raw-database-access}

Bypass plugin interceptors when needed:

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

**Use Cases:**
- Admin operations requiring full database access
- Plugin internal queries (avoid double-filtering)
- Performance-critical queries

### 6. Multi-Database Testing {#6-multi-database-testing}

When checking a migration against the current Kysera checkout, run the
multi-database suite on disposable services. The root command delegates to
`xec test-docker`. Docker Compose supplies PostgreSQL and MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

If CI already provisions dedicated test services, configure the hosts and
ports, wait for readiness and run the suite directly.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Deprecation Notices {#deprecation-notices}

### 1. Direct Kysely Instance with Plugins (Soft Deprecation) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**What's Deprecated:**
Passing raw Kysely instances to Repository or DAL when using plugins.

**Current Behavior (v0.7):**
Still works, but plugins won't intercept queries in DAL.

**Recommended Approach:**
Use `createExecutor()` for plugin support:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Timeline:**
- v0.7: Soft deprecation (warning in docs)
- v0.8: Deprecation warning in console
- v1.0: May require executor for plugins

### 2. Helper Functions in @kysera/dialects (Soft Deprecation) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**What's Deprecated:**
Helper functions like `tableExists(db, table, dialect)`.

**Recommended Approach:**
Use the adapter pattern:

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

**Timeline:**
- v0.7: Soft deprecation (recommendation in docs)
- Future versions: May be removed in favor of adapter pattern

## Troubleshooting {#troubleshooting}

### Issue: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Cause:** Missing peer dependency.

**Solution:** Install `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Issue: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Cause:** MSSQL's `OFFSET/FETCH NEXT` syntax requires an ORDER BY clause.

**Solution:** Add `.orderBy()` to your query:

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

### Issue: Plugins Not Applying in DAL Queries {#issue-plugins-not-applying-in-dal-queries}

**Cause:** Passing raw Kysely instance instead of executor.

**Solution:** Create executor and pass it to DAL queries:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Issue: Memory Leak in Tests {#issue-memory-leak-in-tests}

**Cause:** Not destroying executor after tests.

**Solution:** Call `destroyExecutor(executor)` in cleanup:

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

### Issue: Type Errors After Upgrade {#issue-type-errors-after-upgrade}

**Cause:** Outdated type definitions.

**Solution:** Clear caches and rebuild:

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

## Performance Considerations {#performance-considerations}

### Zero Overhead When No Plugins {#zero-overhead-when-no-plugins}

The executor has **zero overhead** when no plugins are registered or when plugins don't use interceptors:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Plugin Interception Overhead {#plugin-interception-overhead}

Benchmark results (relative to plain Kysely):

| Scenario                     | Overhead |
| ---------------------------- | -------- |
| Plain Kysely                 | 1.0x     |
| Executor with no plugins     | ~1.0x    |
| Executor with 1 plugin       | ~1.1x    |
| Executor with 3 plugins      | ~1.2x    |
| Executor with 5 plugins      | ~1.3x    |

**Optimization:** Use specific plugins only where needed, not globally.

### Transaction Performance {#transaction-performance}

Transactions inherit plugins with minimal overhead:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Testing Updates {#testing-updates}

### Multi-Database Testing {#multi-database-testing}

To include experimental SQL Server alongside PostgreSQL and MySQL in
the current Kysera checkout, use the same [Docker setup](/docs/guides/multi-database#docker-setup)
with `--mssql`. Xec owns startup, test execution and cleanup.

```bash
pnpm test:docker --mssql
```

### Test Utilities {#test-utilities}

New testing utilities in v0.7:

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

## Next Steps {#next-steps}

After migrating to v0.7:

1. **Read the Executor Documentation:** [API Reference](/docs/api/executor)
2. **Explore Plugin Capabilities:** [Plugin Overview](/docs/plugins/overview)
3. **Review Best Practices:** [Best Practices Guide](/docs/guides/best-practices)
4. **Try CQRS-lite Pattern:** [Repository vs DAL Guide](/docs/guides/dal-vs-repository)
5. **Check MSSQL Support:** [Dialects API](/docs/api/dialects)

## Getting Help {#getting-help}

If you encounter issues during migration:

- **Documentation:** Check the [API Reference](/docs/api/overview)
- **GitHub Issues:** [Report a bug or ask a question](https://github.com/kysera-dev/kysera/issues)

## See Also {#see-also}

- [Executor API](/docs/api/executor) - Complete executor reference
- [Repository API](/docs/api/repository) - Repository pattern reference
- [DAL API](/docs/api/dal) - Functional DAL reference
- [Best Practices](/docs/guides/best-practices) - Production patterns
- [Repository vs DAL](/docs/guides/dal-vs-repository) - Pattern comparison
- [Pagination Guide](/docs/guides/pagination) - MSSQL pagination support
- [Dialects API](/docs/api/dialects) - Multi-database support
