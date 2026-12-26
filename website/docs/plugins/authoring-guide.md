---
title: Plugin Authoring Guide
description: How to create custom plugins for Kysera
---

# Plugin Authoring Guide {#plugin-authoring-guide}

Learn how to create custom plugins to extend Kysera's functionality using **@kysera/executor's** Unified Execution Layer.

## Plugin Architecture {#plugin-architecture}

Kysera plugins are powered by **@kysera/executor**, which provides a unified execution layer for both Repository and DAL patterns. The architecture combines:

- **Query Interception**: Modify queries before execution (works in both patterns)
- **Method Override**: Add/wrap repository methods (Repository only)
- **Lifecycle Hooks**: Initialize plugins with `onInit`
- **Type Safety**: Full TypeScript support throughout
- **Dependency Management**: Automatic validation, ordering, and conflict detection

Plugins can use both interception and method override together, providing flexibility while maintaining predictability.

## Plugin Interface {#plugin-interface}

<!-- doc-snippet: skip -->
```typescript
import type { Plugin } from '@kysera/executor'

interface Plugin {
  // Identity
  readonly name: string // Unique plugin name (e.g., '@kysera/soft-delete')
  readonly version: string // Semantic version

  // Dependencies and ordering
  readonly dependencies?: readonly string[] // Plugins that must load first
  readonly priority?: number // Higher = runs first (default: 0)
  readonly conflictsWith?: readonly string[] // Incompatible plugins

  // Lifecycle: Initialize plugin (called once during setup)
  // Receives the RAW Kysely instance — queries here run without interception
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  // Query interception: Works in both Repository and DAL patterns
  // Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Repository extension: Repository pattern only
  // Add/wrap methods after repository creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle: Cleanup plugin (called when executor is destroyed)
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  readonly table: string // Base table name (alias and schema stripped)
  readonly alias?: string // Table alias ('users as u' → 'u')
  readonly tableExpression?: string // Original expression as written
  readonly schema?: string // Set when withSchema() was called
  readonly metadata: Record<string, unknown> // Plugin communication + app-seeded opt-outs
}
```

**Context Properties:**

- **`schema`**: Set when user calls `executor.withSchema('schema_name')`. Use this to access user-specified schema in multi-tenant applications.
- **`alias` / `tableExpression`**: Qualify column conditions with `context.alias ?? context.table` — once a table is aliased, SQL exposes only the alias as correlation name.
- **`metadata`**: Plugin-to-plugin communication, and also seedable from application code via `withPluginMetadata(executor, {...})`. Plugins may honor *behavioral* opt-outs from it (row visibility, verbosity), but must NOT honor security bypasses — the channel is reachable by any caller holding the executor.

### Intercepted Methods {#intercepted-methods}

The executor intercepts these Kysely methods for plugin processing:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Creating a Plugin {#creating-a-plugin}

### Step 1: Define Options {#step-1-define-options}

```typescript example
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Step 2: Create Plugin Factory {#step-2-create-plugin-factory}

```typescript example
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Step 3: Export Plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Plugin Patterns {#plugin-patterns}

### 1. Query Interception (Recommended for filtering) {#1-query-interception-recommended-for-filtering}

Modify queries before execution. Works in **both Repository and DAL patterns**:

```typescript
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Intercepted methods:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Repository Extension (Recommended for new methods) {#2-repository-extension-recommended-for-new-methods}

Add or replace repository methods (Repository pattern only):

```typescript
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Scoped Opt-Outs with withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Extension methods sometimes need to see rows their own plugin normally hides — `findWithDeleted()` must skip the soft-delete filter, for example. Do **not** bypass the executor for this. Derive a metadata-scoped executor with `withPluginMetadata` and make your interceptor honor the flag:

```typescript
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

The metadata channel is scoped: only plugins that explicitly read a key react to it, and every other interceptor still runs. This is how the first-party soft-delete and audit plugins implement `findWithDeleted()`, `restore()`, and old-value capture. Plugins may honor *behavioral* opt-outs this way (row visibility, verbosity), but must never honor security bypasses — the channel is reachable by any caller holding the executor.

:::danger{title="getRawDb bypasses every plugin"}
`getRawDb(executor)` returns the raw Kysely instance with **all** interception disabled — including security plugins. Implementing `findWithDeleted()` with `getRawDb` is exactly the anti-pattern removed in Kysera 0.9: combined with RLS it leaked other tenants' rows. Reserve `getRawDb` for genuinely plugin-free internals (e.g. dialect detection), never for row-visibility opt-outs.
:::

## Plugin Toolkit (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` exports a small plugin-base toolkit that the first-party plugins are built on. Use it to get consistent options, defaults, and table filtering:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Export | Purpose |
| ------ | ------- |
| `BasePluginOptions` | Standard options every plugin should accept: `logger` plus the `TableFilterConfig` fields (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Adds `primaryKeyColumn` (default `'id'`) |
| `createPluginConfig(name, options)` | Resolves options into a config with defaults applied |
| `createPluginMetadata(name, version, options?)` | Builds the `name`/`version`/`priority`/`dependencies`/`conflictsWith` block |
| `PLUGIN_PRIORITIES` | Priority tiers: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Whitelist/blacklist matching — a `tables` whitelist takes precedence over `excludeTables` |

## Type Safety {#type-safety}

### Define Extended Repository Type {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Export Options Schema {#export-options-schema}

```typescript example
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Testing Plugins {#testing-plugins}

### Unit Tests {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Integration Tests {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Best Practices {#best-practices}

### 1. Use Semantic Versioning {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Document Limitations {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Handle Errors Gracefully {#3-handle-errors-gracefully}

```typescript
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Support Configuration {#4-support-configuration}

```typescript example
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Use Logging {#5-use-logging}

```typescript example
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Declare Dependencies and Priority {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Plugin order resolution:**

1. Topological sort by dependencies
2. Sort by priority (higher first)
3. Alphabetical by name (for stability)

**Validation:**

- Duplicate names → `PluginValidationError`
- Missing dependencies → `PluginValidationError`
- Circular dependencies → `PluginValidationError`
- Conflicts → `PluginValidationError`

## Complete Example: Cache Plugin with Lifecycle {#complete-example-cache-plugin-with-lifecycle}

This plugin caches public string values by explicit key. Register the returned object with `createExecutor`, then use its `get`, `set` and `invalidate` methods around reads and writes. Keep private query results out of this shared cache. `destroyExecutor` stops the cleanup timer and clears the entries.

```typescript example
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Lifecycle Best Practices {#lifecycle-best-practices}

1. **onInit**: Set up resources (connections, intervals, caches)
2. **interceptQuery/extendRepository**: Implement plugin functionality
3. **onDestroy**: Clean up resources to prevent memory leaks

```typescript example
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
