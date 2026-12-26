---
title: Overview
description: Core concepts and architecture of Kysera
---

# Core Concepts Overview {#core-concepts-overview}


Kysera is a **type-safe data access toolkit** built on a layered architecture that allows you to use only what you need while maintaining full type safety and production readiness.

:::info{title="What Kysera Is NOT"}
Kysera is **not a traditional ORM**. It has no:

- Entity mapping or Active Record pattern
- Unit of Work or Identity Map
- Lazy loading or automatic relationship loading
- Hidden state management or change tracking

Instead, Kysera provides lightweight patterns (Repository, DAL) and plugins on top of Kysely's query builder.
:::

## Layered Architecture {#layered-architecture}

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

Layers are adoption levels, not package dependencies — each one is optional, and the infrastructure packages sit beside the stack rather than inside it (nothing else depends on them). See [Architecture](/docs/core-concepts/architecture) for the real dependency graph.

### Layer 0: Kysely Foundation {#layer-0-kysely-foundation}

You can use Kysely directly without any Kysera wrapper:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Layer 1: Core Utilities {#layer-1-core-utilities}

The minimal core package (~8KB) provides essential utilities:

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

### Layer 2: Foundation Layer - Unified Execution {#layer-2-foundation-layer---unified-execution}

The `@kysera/executor` package is the **foundation** for Kysera's plugin system, providing a plugin-aware wrapper around Kysely:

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

**Key Features:**

- **Query Interception** - Plugins can modify queries before execution
- **Zero Overhead** - No performance penalty when no interceptor plugins are registered
- **Type Safe** - Full TypeScript support with Kysely types preserved
- **Transaction Propagation** - Plugins automatically work in transactions
- **Plugin Validation** - Detects conflicts, missing dependencies, and circular dependencies

**Why `@kysera/executor` is the Foundation:**

- **Enables Unified Plugin System** - Plugins work with both Repository and DAL patterns
- **Query Interception** - Automatic filtering (soft-delete, RLS) without code changes
- **Minimal Dependencies** - Focused package that both `@kysera/dal` and `@kysera/repository` depend on
- **Transaction Propagation** - Plugins automatically work in nested transactions

### Layer 1.5: Infrastructure (Opt-in) {#layer-15-infrastructure-opt-in}

Add production utilities from separate packages:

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

### Layer 3: Data Access {#layer-3-data-access}

Choose your data access style:

**Repository Pattern** - Structured CRUD with validation and **full plugin support**:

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

**Functional DAL** - Type-inferred queries with **query interceptor support** via `KyseraExecutor`:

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

:::tip{title="Choosing Between Repository and DAL"}
Both patterns now support query interceptor plugins through `@kysera/executor`:

- **Repository**: Query interceptors + extension methods (e.g., `repo.softDelete()`)
- **DAL with KyseraExecutor**: Query interceptors only (automatic filtering)
- **DAL without KyseraExecutor**: No plugin support (manual everything)

Use **Repository** when you need extension methods and validation.
Use **DAL with KyseraExecutor** when you need plugin filtering without repository overhead.
See [Repository vs DAL Guide](/docs/guides/dal-vs-repository) for detailed comparison.
:::

### Layer 4: Plugins {#layer-4-plugins}

Extend repository functionality with plugins:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Key Concepts {#key-concepts}

### Unified Execution Layer {#unified-execution-layer}

The `@kysera/executor` package provides `KyseraExecutor`, a plugin-aware wrapper around Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

This enables:

1. **Plugin interception** - Modify queries before execution
2. **Transaction propagation** - Plugins automatically work in transactions
3. **Unified plugin system** - Same plugins work with Repository and DAL patterns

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

**Plugin Types:**

- **Query Interceptors** (`interceptQuery`) - Work with both Repository and DAL
- **Repository Extensions** (`extendRepository`) - Work only with Repository

### Executor Pattern (Legacy) {#executor-pattern-legacy}

The `Executor` type allows factories to work with both Kysely and Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

This pattern is now enhanced by `KyseraExecutor`, which extends it with plugin support:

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

### Smart Validation {#smart-validation}

Kysera uses a smart validation strategy for optimal performance:

- **Input validation**: Always enabled (validates user data)
- **Output validation**: Configurable (development vs production)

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

### Type Mapping {#type-mapping}

Kysera maintains full type safety through a three-layer type system:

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

## What's Next {#whats-next}

- [Architecture](/docs/core-concepts/architecture) - Deep dive into the architecture
- [Repository Pattern](/docs/core-concepts/repository-pattern) - Learn about repositories
- [Repository vs DAL](/docs/guides/dal-vs-repository) - Choose the right data access pattern
- [Transactions](/docs/core-concepts/transactions) - Transaction handling
- [Validation](/docs/core-concepts/validation) - Validation strategies
- [Error Handling](/docs/core-concepts/error-handling) - Error types and parsing
