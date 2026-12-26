---
title: Architecture
description: Understanding Kysera's architectural design and patterns
---

# Architecture {#architecture}


Kysera follows a modular, layered architecture designed for flexibility, type safety, and production readiness. The architecture is built on three core layers: **Core Utilities** → **Executor (Foundation)** → **Data Access Patterns (DAL/Repository)**.

## Design Principles {#design-principles}

### 1. Minimal Core, Optional Everything {#1-minimal-core-optional-everything}

The core package is intentionally minimal (~8KB):

- Error handling and error codes
- Pagination helpers (offset and cursor-based)
- Type definitions (Executor, Timestamps, etc.)
- Logger interface

Infrastructure utilities (health, retry, debug, testing) are separate opt-in packages:

- `@kysera/infra` - Health checks, retry, circuit breaker, shutdown
- `@kysera/debug` - Query logging, profiling, SQL formatting
- `@kysera/testing` - Test utilities (transaction rollback, factories)

Everything else (repository pattern, plugins) is optional and tree-shakeable.

### 2. Minimal External Dependencies {#2-minimal-external-dependencies}

Core packages have minimal runtime dependencies:

- `@kysera/executor` has zero runtime dependencies (only `kysely` as a peer dependency)
- `@kysera/core` lists `@kysera/executor` as a dependency but only imports types from it
- All other core packages depend only on internal Kysera packages

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

This ensures:

- Minimal security surface
- No bloat from transitive dependencies
- Full control over code execution
- Tree-shakeable exports

### 3. ESM-Only Architecture {#3-esm-only-architecture}

Kysera is ESM-only for modern environments:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Benefits:

- Faster module loading
- Better tree-shaking
- Deno and Bun compatible
- No CommonJS overhead

### 4. TypeScript Strict Mode {#4-typescript-strict-mode}

All packages use the strictest TypeScript configuration:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## 3-Layer Architecture {#3-layer-architecture}

The modern architecture features **@kysera/executor** as the foundation layer:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

The solid path is the query path: your application calls a repository or DAL query, the executor applies registered plugins to the query builder, and the final SQL runs through Kysely against the database. Details the diagram compresses:

- **Plugins** register with the executor once (`createExecutor(db, [...])`) and from then on intercept every query, no matter which data access pattern issued it.
- **@kysera/executor** is ~8KB with zero runtime dependencies; its `KyseraExecutor` type extends `Kysely<DB>`, so it drops in anywhere a Kysely instance is expected.
- **Utility packages** sit beside the stack, not inside the query path: `@kysera/core` (~8KB) is a runtime dependency of the pattern and plugin packages, while `@kysera/infra`, `@kysera/debug`, and `@kysera/testing` are opt-in and depended on by nothing else.

### Dependency Flow {#dependency-flow}

Arrows point from a package to what it depends on:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Two edges deserve a note: `@kysera/core` lists `@kysera/executor` as a dependency but only imports types from it, so no executor code lands in core bundles. And `@kysera/audit`, `@kysera/rls`, and `@kysera/timestamps` additionally declare `@kysera/repository` as a peer dependency for their repository extensions — `@kysera/soft-delete` does not need it.

## Repository Factory Pattern {#repository-factory-pattern}

The factory pattern enables clean dependency injection:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Plugin Architecture {#plugin-architecture}

Plugins extend functionality through the `@kysera/executor` foundation layer:

### Plugin Flow Through Executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Query Interceptors (Work with Both Repository & DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modify queries before execution through the executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Repository Extensions (Work with Repository Only) {#2-repository-extensions-work-with-repository-only}

Add new methods to repositories:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Performance Characteristics {#performance-characteristics}

| Package            | Size        | Overhead                  | Dependencies |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | Minimal                   | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms (no interceptors)  | 0            |
|                    |             | &lt;0.2ms (with interceptors)| (kysely peer)|
| @kysera/repository | ~22KB       | &lt;0.3ms per query          | executor, dal, core|
| @kysera/dal        | ~4KB        | &lt;0.2ms per query          | executor, core|
| @kysera/infra      | ~12KB       | &lt;0.2ms per query          | core         |
| @kysera/debug      | ~5KB        | &lt;0.1ms per query          | core         |
| @kysera/testing    | ~6KB        | Dev-only                  | core         |
| Plugins            | 4-12KB each | &lt;0.1ms per query          | executor, core|

### Benchmarks {#benchmarks}

- Cursor pagination: 72K queries/second
- Debug plugin: 18K queries/second with memory management
- Cursor encoding: 4-5M operations/second
