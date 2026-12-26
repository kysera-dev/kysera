---
title: Introduction
description: Type-safe repositories, functional queries and plugins for Kysely
---

# Kysera {#kysera}

Use repositories for validated writes and functional queries for reads, sharing a single Kysely executor.

## What is Kysera? {#what-is-kysera}

Kysera builds on [Kysely](https://kysely.dev). You define table types and choose which repositories, queries and plugins to use. Kysera leaves entity tracking, lazy loading and transaction boundaries to the application.

- **Unified Execution Layer** (`@kysera/executor`) - Foundation for plugin interception across all query patterns
- **Repository Pattern** with validation-agnostic design (Zod, Valibot, TypeBox, or native)
- **Functional DAL** for type-inferred queries and context-based transactions
- **Plugin System** with shared query interceptors and repository-specific extensions for soft delete, audit, timestamps and RLS
- **Infrastructure Utilities** (health checks, retry, circuit breaker) as opt-in packages
- **Zero External Dependencies** in core packages
- **Full TypeScript** with strict mode support
- **Cross-Runtime Compatibility** - Node.js >=22.0.0, Bun >=1.0.0, Deno (experimental)

## Philosophy {#philosophy}

> "Start minimal, grow as needed, stay transparent."

### Core Principles {#core-principles}

1. **Minimal Core, Optional Everything**
   - Core contains only essential utilities (~8KB): errors, pagination, types, logger
   - Infrastructure (health, retry, shutdown) is a separate opt-in package
   - Repository pattern is optional
   - All features are opt-in plugins
   - Tree-shakeable ESM architecture

2. **Explicit Over Implicit**
   - Every operation is traceable
   - No hidden context propagation
   - Transaction boundaries are clear
   - No automatic behaviors

3. **Validation-Agnostic Design**
   - Use any validation library: Zod, Valibot, TypeBox, or none
   - ValidationSchema adapter interface for library independence
   - Backward compatible with existing Zod schemas

4. **Dual API Approach**
   - **Repository Pattern**: CRUD operations with validation for structured access
   - **Functional DAL**: Type-inferred queries with context passing for complex operations

5. **Production-First Design**
   - Health checks via @kysera/infra (opt-in)
   - Graceful shutdown support
   - Circuit breaker and retry logic
   - Comprehensive error handling

## Package Overview {#package-overview}

### Core Packages {#core-packages}

| Package                                    | Description                                 | Size  |
| ------------------------------------------ | ------------------------------------------- | ----- |
| [@kysera/core](/docs/api/core)             | Error handling, pagination, types, logger   | ~8KB  |
| [@kysera/executor](/docs/api/executor)     | Unified Execution Layer (plugin foundation) | ~9KB  |
| [@kysera/repository](/docs/api/repository) | Repository pattern with validation adapters | ~22KB |
| [@kysera/dal](/docs/api/dal)               | Functional Data Access Layer                | ~4KB  |

### Infrastructure Packages (Opt-in) {#infrastructure-packages-opt-in}

| Package                                    | Description                                      | Size  |
| ------------------------------------------ | ------------------------------------------------ | ----- |
| [@kysera/dialects](/docs/api/dialects)     | Database adapters and schema introspection      | ~22KB |
| [@kysera/infra](/docs/api/infra)           | Health checks, retry, circuit breaker, shutdown  | ~12KB |
| [@kysera/debug](/docs/api/debug)           | Query logging, profiling, SQL formatting         | ~5KB  |
| [@kysera/testing](/docs/api/testing)       | Test utilities (transaction rollback, factories) | ~6KB  |
| [@kysera/migrations](/docs/api/migrations) | Migration system with dry-run support            | ~14KB |

### Plugins {#plugins}

| Package                                          | Description                 | Size  |
| ------------------------------------------------ | --------------------------- | ----- |
| [@kysera/soft-delete](/docs/plugins/soft-delete) | Soft delete plugin          | ~4KB  |
| [@kysera/audit](/docs/plugins/audit)             | Audit logging plugin        | ~11KB |
| [@kysera/timestamps](/docs/plugins/timestamps)   | Automatic timestamps plugin | ~4KB  |
| [@kysera/rls](/docs/plugins/rls)                 | Row-level security plugin   | ~53KB |

## Architecture {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Quick Example {#quick-example}

### Repository Pattern with Plugins {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Functional DAL with Plugins {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Requirements {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0, or Deno (experimental)
- **TypeScript**: ^6.0.3 (recommended for best type inference)
- **Kysely**: >=0.29.0 (peer dependency)
- **Repository validation** is optional. Use Zod ^4.3.6, Valibot, TypeBox, or a custom adapter. `@kysera/migrations` requires Zod ^4.3.6.
- **Module System**: ESM-only (no CommonJS)

## Database Support {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Next Steps {#next-steps}

- [Getting Started](/docs/getting-started) - Quick 5-minute setup guide
- [Core Concepts](/docs/core-concepts/overview) - Understand the architecture
- [API Reference](/docs/api/overview) - Browse all packages
- [CLI](/docs/cli/overview) - Initialize a project and run migrations
