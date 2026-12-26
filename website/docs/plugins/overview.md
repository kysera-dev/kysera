---
title: Plugin Overview
description: Overview of Kysera's plugin system
---

# Plugin System {#plugin-system}

Kysera's plugin system allows you to extend repository functionality without modifying core code. All plugins work through **@kysera/executor's** Unified Execution Layer, providing consistent behavior across both Repository and DAL patterns.

## Available Plugins {#available-plugins}

| Plugin                                   | Package               | Description                              |
| ---------------------------------------- | --------------------- | ---------------------------------------- |
| [Soft Delete](/docs/plugins/soft-delete) | `@kysera/soft-delete` | Mark records as deleted without removing |
| [Audit](/docs/plugins/audit)             | `@kysera/audit`       | Track all database changes with history  |
| [Timestamps](/docs/plugins/timestamps)   | `@kysera/timestamps`  | Automatic created_at/updated_at          |
| [RLS](/docs/plugins/rls)                 | `@kysera/rls`         | Row-level security for multi-tenant apps |

## Using Plugins {#using-plugins}

### Basic Setup with Repository Pattern {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Basic Setup with DAL Pattern {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Plugin Architecture {#plugin-architecture}

Kysera's plugin system is built on **@kysera/executor**, which provides a unified execution layer for both Repository and DAL patterns. Plugins are validated, sorted by dependencies and priority, and can extend functionality in multiple ways:

### 1. Query Interception {#1-query-interception}

Modify query builders before execution. Works in **both Repository and DAL patterns**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Intercepted operations:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Repository Extension (Repository only) {#2-repository-extension-repository-only}

Add new methods to repositories:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Plugin Lifecycle {#plugin-lifecycle}

Plugins go through a complete lifecycle managed by the executor:

1. **Validation**: Plugins are validated for dependencies, conflicts, and circular references
2. **Ordering**: Plugin order is resolved via topological sort with priority
3. **Initialization**: `onInit()` is called for each plugin in order
4. **Execution**: Query interception and repository extensions are applied
5. **Cleanup**: `onDestroy()` is called when executor is destroyed (if implemented)

### How It Works {#how-it-works}

1. **createORM** or **createExecutor** validates and initializes plugins
2. **Executor** wraps Kysely with a Proxy that intercepts query-building methods
3. **Query interception** applies to: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Repository extensions** add methods via `extendRepository()`
5. **Transaction wrapping** preserves plugin behavior in transactions
6. **Cleanup** happens via `onDestroy()` when executor is destroyed

**Intercepted Methods:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Plugin Interface {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Aliased tables"}
When adding column conditions in `interceptQuery`, qualify them with `context.alias ?? context.table` — once a table is aliased, SQL exposes only the alias as the correlation name.
:::

## Plugin Order {#plugin-order}

Plugin order is determined by the `resolvePluginOrder` algorithm:

1. **Topological sort**: Plugins with dependencies MUST run after their dependencies
2. **Priority**: Within same level, higher `priority` runs first (default: 0)
3. **Tie-breaking**: Alphabetical by name for stability

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Priority Guidelines"}

- **1100**: Context plugins (schema routing, request scoping) - run before security so security plugins can read the resolved context; the built-in `schemaPlugin` from `@kysera/executor` runs here
- **1000**: Security plugins (RLS) - must enforce access policies before anything else
- **500**: Filter plugins (soft-delete) - filter records after security
- **100**: Transform plugins (timestamps) - modify data
- **50**: Audit plugins - capture final state after all transformations
- **0**: Default priority
- **-100**: Debug plugins - logging, profiling (runs last)

These tiers are exported as `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) from `@kysera/core`.
:::

## Plugin Validation {#plugin-validation}

The **@kysera/executor** package validates plugins during initialization to ensure correctness:

**Validation checks:**

- ✅ No duplicate plugin names
- ✅ All dependencies are present
- ✅ No circular dependencies (detected via DFS)
- ✅ No conflicting plugins

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**Validation happens automatically:**

- When calling `createORM(db, plugins)` (via `createExecutor`)
- When calling `createExecutor(db, plugins)` directly

If a plugin's `onInit()` throws during executor creation, the failure surfaces as a `PluginValidationError` with type `'INITIALIZATION_FAILED'`.

## Creating Custom Plugins {#creating-custom-plugins}

See the [Plugin Authoring Guide](/docs/plugins/authoring-guide) for detailed instructions on creating your own plugins.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
