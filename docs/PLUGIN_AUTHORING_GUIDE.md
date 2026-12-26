# Kysera Plugin Authoring Guide

Use the shared executor for query-builder interception and the repository layer for operations that need a row or a completed write. Start with the [public plugin types](../packages/executor/src/types.ts). The examples assume a Kysely connection named `db` with a `users` table.

## Plugin Architecture

`createExecutor` validates names, dependencies and conflicts, then calls `onInit` in the resolved order. Dependencies come first. Among available plugins the higher priority runs first, with ties broken by name. `createExecutorSync` skips initialization.

`createORM(executor)` reuses an executor's registered plugins. Its `createRepository` method applies repository extensions, including on transaction rebinding. Build the repository from the executor supplied to the factory. Closing over a separate database would bypass the active transaction or query filters.

## Plugin Interface

```typescript
import type { Plugin, QueryBuilderContext } from '@kysera/executor'
```

| Member | Contract |
| --- | --- |
| `name`, `version` | Required strings. Give each registered plugin a unique name. |
| `dependencies`, `conflictsWith`, `priority` | Optional ordering and validation constraints. |
| `onInit(db)` | May perform asynchronous initialization before the executor is returned. |
| `interceptQuery(qb, context)` | Synchronous. Return the current builder or a builder of the same type. |
| `extendRepository(repo)` | Return a repository preserving the original interface. |
| `onDestroy()` | Release plugin resources. `destroyExecutor` calls these hooks in reverse order. |

`QueryBuilderContext` supplies `operation`, `table`, optional `schema`, `alias` and `tableExpression`, and a metadata object. For `public.users as u`, use `users` for table selection and `u` to qualify columns in predicates.

## Plugin Patterns

### Query filtering

The executor intercepts supported string table references passed to `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` and `mergeInto`. The corresponding operations are `select`, `insert`, `update`, `delete`, `replace` and `merge`. Only use builder methods available for that operation. Raw SQL, joined relations and expression-based table references need separate review.

The [soft-delete implementation](../packages/soft-delete/src/index.ts) narrows reads, updates and deletes to live rows. A delete builder still issues a physical delete. A repository's `softDelete` method performs the timestamp update.

### Repository methods

Use `extendRepository` for writes that need input validation, access to previous values or query results. The [audit implementation](../packages/audit/src/index.ts) records mutations in the transaction that owns the write. Calling a raw query builder directly does not invoke repository methods.

### Result processing and diagnostics

Use `mapRow` on a repository for application-level mapping. For execution timings, [wrap Kysely with the debug plugin](../packages/debug/README.md). The Kysera `Plugin` interface has no `afterQuery` or `onError` callback. An interceptor observes builder creation, which may never lead to execution.

## Creating a Plugin

The following example counts how often a builder is created for a named table. It also adds a read-only method to the corresponding repository.

```typescript
// src/plugin.ts
import { isRepositoryLike, type Plugin, type QueryBuilderContext } from '@kysera/executor'

export function observeTable(table: string): Plugin {
  let builds = 0
  return {
    name: 'example/observe-table',
    version: '1.0.0',
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.table === table) builds++
      return qb
    },
    extendRepository<T extends object>(repo: T): T {
      if (!isRepositoryLike(repo) || repo.tableName !== table) return repo
      return { ...repo, builderCount: () => builds }
    }
  }
}
```

The count belongs to one plugin instance. The caller controls its lifetime. Keep request identities and permission decisions out of shared counters and mutable globals.

## Testing Plugins

Use a real Kysely instance in the test fixture. Compiling a query exercises the proxy without sending a statement to the database. This example uses the `users` schema from the [getting started guide](./GETTING_STARTED.md).

```typescript
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, nativeAdapter } from '@kysera/repository'
import { observeTable } from '../src/plugin.js'

it('counts aliased builders and exposes the repository extension', async () => {
  const executor = await createExecutor(db, [observeTable('users')])
  try {
    const orm = await createORM<Database>(executor)
    const repo = orm.createRepository(exec =>
      createRepositoryFactory(exec).create({
        tableName: 'users',
        mapRow: row => row,
        schemas: { create: nativeAdapter<{ name: string; email: string }>() }
      })
    )
    if (!('builderCount' in repo) || typeof repo.builderCount !== 'function') {
      throw new Error('Expected the users repository extension')
    }
    const before = repo.builderCount()
    executor.selectFrom('users as u').select('u.id').compile()
    expect(repo.builderCount()).toBe(before + 1)
  } finally {
    await destroyExecutor(executor)
  }
})
```

The fixture owns `db` and closes it separately with `await db.destroy()`. Add integration tests for actual affected rows, error propagation and rollback when a plugin changes writes.

## Best Practices

- Use the exported `Plugin` type. Declare dependencies explicitly and cover missing, duplicate and conflicting registrations.
- Test schema-qualified tables, aliases, nested transactions and disabled interception.
- Treat metadata as caller-controlled. Never use a metadata flag as proof of authorization.
- Verify that extension methods use the current transaction after rebinding. Check bulk and single-row writes separately.
- Avoid logging raw query parameters, tokens or entire rows. Keep diagnostic failures separate from the outcome of a write.

## Examples

- [Executor and lifecycle](../packages/executor/README.md)
- [Soft deletion and restore](../packages/soft-delete/README.md)
- [Timestamps](../packages/timestamps/README.md)
- [Audit history](../packages/audit/README.md)
- [Row-level security](../packages/rls/README.md)
