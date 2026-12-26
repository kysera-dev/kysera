---
title: API Overview
description: API reference overview for all Kysera packages
---

# API Reference {#api-reference}

Complete API documentation for all Kysera packages.

:::info{title="What is Kysera?"}
Kysera is a **type-safe data access toolkit** built on Kysely, not a traditional ORM. It provides composable patterns (Repository, DAL) and plugins for common database features, while maintaining Kysely's lightweight philosophy and full SQL control.
:::

:::tip{title="Unified Execution Layer"}
Kysera now features a **Unified Execution Layer** powered by `@kysera/executor`. This foundation package enables plugins to work seamlessly with both Repository and DAL patterns through query interception. [Learn more about the architecture](#architecture-overview).
:::

## Architecture Overview {#architecture-overview}

Kysera follows a layered architecture with `@kysera/executor` as the foundation:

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

**Key Concepts:**

- **@kysera/executor** wraps Kysely instances with plugin interception capabilities
- **Query interceptors** (e.g., soft-delete filters, RLS policies) apply to supported builder calls through the executor in both Repository and DAL code. See [interception limits](/docs/api/executor#limitations).
- **Repository extensions** provide methods such as `repo.softDelete()` and `repo.restore()` and wrap repository writes for timestamps and audit logging.

## Package Index {#package-index}

### Core Packages {#core-packages}

| Package                                    | Description                                        | Bundle Size |
| ------------------------------------------ | -------------------------------------------------- | ----------- |
| [@kysera/core](/docs/api/core)             | Core utilities - errors, pagination, logger, types | ~8 KB       |
| [@kysera/executor](/docs/api/executor)     | **Foundation**: Unified plugin execution layer     | ~8 KB       |
| [@kysera/repository](/docs/api/repository) | Repository pattern with validation                 | ~22 KB      |
| [@kysera/dal](/docs/api/dal)               | Functional Data Access Layer                       | ~4 KB       |

### Infrastructure Packages {#infrastructure-packages}

| Package                                    | Description                                            | Bundle Size |
| ------------------------------------------ | ------------------------------------------------------ | ----------- |
| [@kysera/infra](/docs/api/infra)           | Health checks, retry, circuit breaker, shutdown        | ~12 KB      |
| [@kysera/dialects](/docs/api/dialects)     | Dialect-specific utilities - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB      |
| [@kysera/debug](/docs/api/debug)           | Query logging, profiling, SQL formatting               | ~5 KB       |
| [@kysera/testing](/docs/api/testing)       | Testing utilities and factories                        | ~6 KB       |
| [@kysera/migrations](/docs/api/migrations) | Database migration system                              | ~12 KB      |

### Plugin Packages {#plugin-packages}

| Package                                      | Description                          | Bundle Size |
| -------------------------------------------- | ------------------------------------ | ----------- |
| [@kysera/soft-delete](/docs/api/soft-delete) | Soft delete functionality            | ~4 KB       |
| [@kysera/timestamps](/docs/api/timestamps)   | Automatic timestamp management       | ~4 KB       |
| [@kysera/audit](/docs/api/audit)             | Comprehensive audit logging          | ~12 KB      |
| [@kysera/rls](/docs/api/rls)                 | Row-Level Security for multi-tenancy | ~53 KB      |

## @kysera/core {#kyseracore}

Core utilities including error handling, pagination, and logging.

| Module                                  | Description                    |
| --------------------------------------- | ------------------------------ |
| [Errors](/docs/api/core/errors)         | Multi-database error parsing   |
| [Pagination](/docs/api/core/pagination) | Offset and cursor pagination   |
| [Logger](/docs/api/core/logger)         | Configurable logging interface |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Package Dependencies {#package-dependencies}

Understanding the dependency hierarchy helps you choose the right packages. Solid arrows are runtime dependencies; dashed arrows are peer dependencies or type-only imports:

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

All four plugin packages depend on `@kysera/core` at runtime and declare `@kysera/executor` as a required peer for the `Plugin` interface; `@kysera/audit`, `@kysera/rls`, and `@kysera/timestamps` also declare `@kysera/repository` as a peer for their repository extensions. In the infrastructure layer, every package depends on `@kysera/core`, and `@kysera/testing` additionally declares `@kysera/executor` and `better-sqlite3` as peers.

:::note
`@kysera/core` lists `@kysera/executor` in its npm `dependencies`, but only imports types from it — no executor runtime code is pulled into core bundles.
:::

**Plugin Capabilities:**

| Plugin Feature                             | Works with Repository | Works with DAL        |
| ------------------------------------------ | --------------------- | --------------------- |
| Query Interceptors (`interceptQuery`)      | ✅ Yes                | ✅ Yes (via executor) |
| Repository Extensions (`extendRepository`) | ✅ Yes                | ❌ No                 |

**Examples:**

- `@kysera/soft-delete`: Automatic filtering works in both; `repo.softDelete()` method only in Repository
- `@kysera/rls`: RLS policies work in both; validation methods only in Repository
- `@kysera/timestamps`: Repository only (no query interception needed)
- `@kysera/audit`: Repository only (no query interception needed)

## @kysera/executor {#kyseraexecutor}

**Foundation package** - Unified plugin execution layer enabling plugins to work with both Repository and DAL patterns. [Full Documentation →](/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Core Concept:** Wraps Kysely instances with plugin interception, allowing automatic query modification (filtering, policies) before execution while maintaining full type safety.

**Key Features:**

- Zero overhead when no interceptor plugins are registered
- Automatic plugin validation (conflicts, dependencies, circular deps)
- Transaction propagation - plugins automatically work in transactions
- Plugin priority and dependency resolution
- `getRawDb()` for bypassing interceptors when needed

**Quick Example:**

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

Type-safe repository pattern implementation with full plugin support. [Full Documentation →](/docs/api/repository)

| Module                                        | Description                  |
| --------------------------------------------- | ---------------------------- |
| [Factory](/docs/api/repository/factory)       | Repository factory functions |
| [Validation](/docs/api/repository/validation) | Validation utilities         |
| [Types](/docs/api/repository/types)           | Type definitions             |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Plugin Integration:** Uses `@kysera/executor` internally, supporting both query interceptors (`interceptQuery`) and repository extensions (`extendRepository`).

## @kysera/dal {#kyseradal}

Functional Data Access Layer for composable queries with query interceptor support via `KyseraExecutor`. [Full Documentation →](/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Plugin Integration:** Works with `@kysera/executor` to support query interceptor plugins (soft-delete, RLS, etc.). Repository extension plugins are not available in DAL.

## @kysera/dialects {#kyseradialects}

Dialect-specific utilities for PostgreSQL, MySQL, SQLite, and MSSQL. [Full Documentation →](/docs/api/dialects)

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

**Core Concept:** Provides a unified adapter interface for dialect-specific operations, enabling portable code that works across PostgreSQL, MySQL, SQLite, and MSSQL.

**Key Features:**

- Unified adapter interface for all supported dialects
- Connection URL parsing and building
- Database introspection (tableExists, getTableColumns, getTables)
- Error detection (unique, foreign key, not-null constraints)
- Dialect-specific SQL helpers (escapeIdentifier, getCurrentTimestamp, formatDate)
- Testing utilities (truncateAllTables, getDatabaseSize)

**Quick Example:**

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

Infrastructure utilities for production applications.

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

Debug and profiling utilities.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Testing utilities for Kysera applications.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Database migration system.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Plugin Packages {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Mark records as deleted without removing them.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Automatic timestamp management.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Comprehensive audit logging.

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

Row-Level Security for multi-tenant applications.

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

## Quick Reference {#quick-reference}

### Creating a Repository {#creating-a-repository}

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

Raw Zod schemas do not satisfy the `ValidationSchema` interface expected by `schemas` — wrap them with `zodAdapter()` (or `valibotAdapter()` / `typeboxAdapter()` for other validators).

### Using Plugins (Unified Approach) {#using-plugins-unified-approach}

With the Unified Execution Layer, create an executor with plugins that work across both Repository and DAL:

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

**Key Points:**

- **Query interceptor plugins** (soft-delete, RLS) → Add to executor
- **Repository extension plugins** (timestamps, audit) → Add to `createORM` (plugin container)
- Both patterns share the same query interceptors for consistent behavior
- `createORM` is a plugin container/repository manager, not a traditional ORM

### Error Handling {#error-handling}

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

### Health Checks {#health-checks}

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

### Pagination {#pagination}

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

### Transactions with Plugins {#transactions-with-plugins}

Use the transaction handle for every write and the callback context for every DAL read.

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

## Version Compatibility {#version-compatibility}

| Package | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| All 13 libraries | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` runtime dependency | `>=22.18.0` | `>=1.0` |

The workspace uses Kysely 0.29.10. Zod `^4.3.6` is required by `@kysera/migrations` and optional for `@kysera/repository`. See [Node.js, Bun, and Deno](/docs/guides/runtimes) for the driver and runtime test matrix.

## Database Support {#database-support}

The table summarizes database features. Individual helper support varies. In particular, the [repository upsert helpers](/docs/api/repository#upsert-helpers) require an explicit `ON CONFLICT` target, and the repository does not translate `RETURNING` to SQL Server `OUTPUT`.

| Feature            | PostgreSQL   | MySQL     | SQLite    | MSSQL        |
| ------------------ | ------------ | --------- | --------- | ------------ |
| RETURNING clause   | Native       | Emulated  | Native    | OUTPUT       |
| JSONB columns      | Native       | JSON type | TEXT      | NVARCHAR     |
| Partial indexes    | Supported    | Limited   | Supported | Filtered     |
| Row-level security | Native + App | App-level | App-level | App-level    |
| Boolean type       | true/false   | 1/0       | 1/0       | BIT (1/0)    |
| Pagination         | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
