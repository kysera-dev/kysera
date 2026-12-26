# @kysera/migrations

> Lightweight, type-safe database migration management for Kysera with dry-run support, flexible rollback capabilities, and plugin system.

[Registry and installation](https://github.com/kysera-dev/kysera#registry-and-installation)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue)](https://www.typescriptlang.org/)

## Features

### Core Migration Management

- **Simple API** - Intuitive migration creation and execution
- **Type-safe** - Full TypeScript support with Kysely integration
- **State tracking** - Automatic migration history in database
- **Sequential execution** - Migrations run in order
- **Dry run mode** - Preview changes before execution

### Advanced Features

- **Rollback support** - Roll back one or multiple migrations
- **Partial migration** - Run up to specific migration
- **Status reporting** - View executed and pending migrations
- **Error handling** - Typed errors with `MigrationError` class
- **Transaction support** - Optional transaction wrapping per migration
- **Duplicate detection** - Validates unique migration names

### Developer Experience (v0.5.0+)

- **`defineMigrations()`** - Object-based migration definition
- **`runMigrations()`** - One-liner to run pending migrations
- **`rollbackMigrations()`** - One-liner for rollbacks
- **Migration metadata** - Description, breaking flag, tags, timing

### Plugin System (v0.5.0+)

- **Plugin hooks** - Before/after migration events
- **Built-in plugins** - Logging and metrics plugins
- **Extensible** - Create custom plugins for your needs

## Installation

```bash
# pnpm (recommended)
pnpm add @kysera/migrations kysely@^0.29.10 zod@^4.6.7

# npm
npm install @kysera/migrations kysely@^0.29.10 zod@^4.6.7

# yarn
yarn add @kysera/migrations kysely@^0.29.10 zod@^4.6.7

# bun
bun add @kysera/migrations kysely@^0.29.10 zod@^4.6.7
```

**Note:** Zod is a **required peer dependency** (not optional) for schema validation in the migration system.

## Quick Start

### Basic Usage

```typescript
import type { Kysely } from 'kysely'
import { createMigrationRunner, createMigration } from '@kysera/migrations'

// Use an existing PostgreSQL connection.
interface Database {
  users: { id: number; email: string; name: string }
  posts: { id: number; user_id: number; title: string }
}
declare const db: Kysely<Database>

// Define your migrations
const migrations = [
  createMigration<Database>(
    '001_create_users',
    async db => {
      await db.schema
        .createTable('users')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('email', 'varchar(255)', col => col.notNull().unique())
        .addColumn('name', 'varchar(255)', col => col.notNull())
        .execute()
    },
    async db => {
      await db.schema.dropTable('users').execute()
    }
  ),

  createMigration<Database>(
    '002_create_posts',
    async db => {
      await db.schema
        .createTable('posts')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('user_id', 'integer', col =>
          col.notNull().references('users.id').onDelete('cascade')
        )
        .addColumn('title', 'varchar(255)', col => col.notNull())
        .execute()
    },
    async db => {
      await db.schema.dropTable('posts').execute()
    }
  )
]

// Create migration runner
const runner = createMigrationRunner(db, migrations)

// Run all pending migrations
await runner.up()

// Check status
await runner.status()

// Optional rollback on a disposable database only. This drops the posts table.
// await runner.down(1)
```

### Minimalist API (v0.5.0+)

```typescript
import { Kysely } from 'kysely'
import { defineMigrations, runMigrations } from '@kysera/migrations'

// Define migrations with object syntax
const migrations = defineMigrations({
  '001_create_users': {
    description: 'Create users table with email and name',
    up: async db => {
      await db.schema
        .createTable('users')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('email', 'varchar(255)', col => col.notNull().unique())
        .execute()
    },
    down: async db => {
      await db.schema.dropTable('users').execute()
    }
  },

  '002_create_posts': {
    description: 'Create posts table',
    breaking: false,
    tags: ['schema'],
    up: async db => {
      await db.schema
        .createTable('posts')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('title', 'varchar(255)', col => col.notNull())
        .execute()
    }
  }
})

// One-liner to run all migrations
await runMigrations(db, migrations)
```

### Dry Run Mode

```typescript
import { runMigrations } from '@kysera/migrations'

// Preview what would happen without making changes
const result = await runMigrations(db, migrations, { dryRun: true })

console.log('Would execute:', result.executed)
console.log('Would skip:', result.skipped)
// No actual changes made to database
```

## Execution and recovery contract

The library and CLI share one execution engine. With `useTransactions: true`,
the migration body, history row and checksum are committed in the same transaction.
PostgreSQL advisory locking and the migration itself use the **same connection**,
including with a pool of one. Lock acquisition precedes setup and pending-plan reads.
Calls that overlap on the same runner instance are rejected; separate runners
coordinate through the database lock.

Enable transactions explicitly when using the library (the compatibility default
is `false`). PostgreSQL and SQLite support transactional schema changes. MySQL
DDL can implicitly commit: a transaction option cannot make those statements
rollback-safe. Use an expand/contract rollout and a tested recovery procedure.
See the [PostgreSQL advisory-lock contract](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
and [MySQL implicit commits](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite has no cross-process advisory lock; concurrent writers can fail with a busy
error. Neither the runner nor its framework adapters blindly retry failed migration
bodies. External side effects, including sending mail, do not roll back with SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` and dry runs do not create tables or adopt checksums.
`down(0)` reverts nothing; negative, fractional and non-finite counts are rejected.
`strictRollback` checks the entire rollback plan before running any `down` function.
`upTo` and `reset` use the same plugin lifecycle as `up` and `down`.

Supply a stable `checksum` on each migration to verify its content. The CLI hashes
migration files. The library deliberately does not hash `Function.toString()`:
closures can change without changing that string, and build tools can change the
string without changing behavior. `inspect().unknownChecksums` means integrity
could not be established, **not** that the source was verified. `adoptChecksums()`
is an explicit trust decision; it fills missing checksums and never replaces a
recorded value. `baseline(names)` records a reviewed existing schema without
running DDL. Both operations take the migration lock and update history atomically.

Existing history can be reused instead of copied to a second ledger:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` stores digests inline; `checksumTable` supports a legacy
`name/checksum/recorded_at` sidecar. Use one of them. A configured inline checksum
column is added during write setup if absent. `orderColumn` is stricter: an existing
journal must already contain it; the runner never silently adds an ordering column.
Without it, timestamp ties fall back to the migration key. Integer journals can
use their numeric version order. Preserve your deployed lock identity with
`advisoryLockKey`; PostgreSQL text identities use `hashtext`, allowing compatibility
with existing application locks.

A `MigrationChecksumError` stops a changed migration from running in either
direction. A `MigrationHookError` with `applied: true` means SQL committed and an
after hook failed. An unlock failure is an error, not a successful run. For a lost
connection or uncertain commit acknowledgement, reconnect and inspect history
before taking recovery action. Keep the original database cause in operational
logs; do not automatically reapply based solely on a network error.

The owner of a PostgreSQL pool must also observe asynchronous pool/client `error`
events. Query rejection handling alone does not cover all connection failures.
Keep diagnostic delivery separate from migration success: a notification failure
cannot turn a committed schema change into an unapplied migration.

## API Reference

### Types

#### `Migration`

```typescript
interface Migration {
  name: string
  up: (db: Kysely<any>) => Promise<void>
  down?: (db: Kysely<any>) => Promise<void>
}
```

#### `MigrationWithMeta`

```typescript
interface MigrationWithMeta extends Migration {
  description?: string // Shown in logs
  breaking?: boolean // Shows warning
  estimatedDuration?: number // In milliseconds
  tags?: string[] // For categorization
}
```

#### `MigrationStatus`

```typescript
interface MigrationStatus {
  executed: string[]
  pending: string[]
  total: number
}
```

#### `MigrationResult`

```typescript
interface MigrationResult {
  executed: string[] // Successfully executed
  skipped: string[] // Already executed or no down()
  failed: string[] // Failed migrations
  duration: number // Total time in ms
  dryRun: boolean // Whether dry run mode
}
```

#### `MigrationRunnerOptions`

```typescript
interface MigrationRunnerOptions {
  dryRun?: boolean // Preview only (default: false)
  logger?: KyseraLogger // Logger instance from @kysera/core (default: silentLogger)
  useTransactions?: boolean // Wrap in transactions (default: false)
  stopOnError?: boolean // Stop on first error (default: true)
  verbose?: boolean // Show metadata (default: true)
  advisoryLock?: boolean // Serialize concurrent runners via a DB lock (default: true)
  lockTimeoutMs?: number // Max wait for the advisory lock in ms (default: 60000)
}
```

With `advisoryLock` enabled (the default), the runner takes a database-level lock before executing, so two application instances deploying at once cannot both run the same pending migrations — PostgreSQL uses `pg_try_advisory_lock`, MySQL uses `GET_LOCK`, while SQLite (single-writer by nature) and MSSQL are no-ops. If the lock cannot be acquired within `lockTimeoutMs`, the runner throws a `MigrationLockError`.

#### `MigrationDefinition`

```typescript
interface MigrationDefinition {
  up: (db: Kysely<any>) => Promise<void>
  down?: (db: Kysely<any>) => Promise<void>
  description?: string
  breaking?: boolean
  estimatedDuration?: number
  tags?: string[]
}
```

#### `MigrationDefinitions`

```typescript
type MigrationDefinitions = Record<string, MigrationDefinition>
```

#### `MigrationRunnerWithPluginsOptions`

```typescript
interface MigrationRunnerWithPluginsOptions extends MigrationRunnerOptions {
  plugins?: MigrationPlugin[]
}
```

#### `MigrationErrorCode`

```typescript
type MigrationErrorCode =
  | 'MIGRATION_UP_FAILED'
  | 'MIGRATION_DOWN_FAILED'
  | 'MIGRATION_VALIDATION_FAILED'
```

### Factory Functions

#### `createMigration(name, up, down?)`

Create a simple migration:

```typescript
const migration = createMigration(
  '001_create_users',
  async db => {
    /* up */
  },
  async db => {
    /* down */
  }
)
```

#### `createMigrationWithMeta(name, options)`

Create a migration with metadata:

```typescript
const migration = createMigrationWithMeta('001_create_users', {
  description: 'Create users table',
  breaking: true,
  tags: ['schema', 'users'],
  estimatedDuration: 5000,
  up: async db => {
    /* ... */
  },
  down: async db => {
    /* ... */
  }
})
```

#### `createMigrationRunner(db, migrations, options?)`

Create a MigrationRunner instance:

```typescript
const runner = createMigrationRunner(db, migrations, {
  dryRun: false,
  logger: console.log,
  useTransactions: true
})
```

#### `createMigrationRunnerWithPlugins(db, migrations, options?)`

Create a MigrationRunner with plugin support (async factory):

```typescript
const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin(), createMetricsPlugin()],
  useTransactions: true
})

// Runner is ready with plugins initialized via onInit
await runner.up()
```

### One-Liner Functions (v0.5.0+)

#### `defineMigrations(definitions)`

Define migrations using object syntax:

```typescript
const migrations = defineMigrations({
  '001_users': {
    description: 'Create users',
    up: async db => {
      /* ... */
    },
    down: async db => {
      /* ... */
    }
  }
})
```

#### `runMigrations(db, migrations, options?)`

Run all pending migrations:

```typescript
const result = await runMigrations(db, migrations)
const result = await runMigrations(db, migrations, { dryRun: true })
```

#### `rollbackMigrations(db, migrations, steps?, options?)`

Rollback migrations:

```typescript
await rollbackMigrations(db, migrations) // Last 1
await rollbackMigrations(db, migrations, 3) // Last 3
await rollbackMigrations(db, migrations, 1, { dryRun: true })
```

#### `getMigrationStatus(db, migrations, options?)`

Get migration status:

```typescript
const status = await getMigrationStatus(db, migrations)
console.log(`Executed: ${status.executed.length}`)
console.log(`Pending: ${status.pending.length}`)
```

### MigrationRunner Methods

#### `up(): Promise<MigrationResult>`

Run all pending migrations:

```typescript
const result = await runner.up()
console.log(`Executed: ${result.executed.length} migrations`)
```

#### `down(steps?): Promise<MigrationResult>`

Rollback last N migrations:

```typescript
await runner.down(1) // Rollback last one
await runner.down(3) // Rollback last three
```

#### `status(): Promise<MigrationStatus>`

Get migration status:

```typescript
const status = await runner.status()
// Logs status to console and returns object
```

#### `reset(): Promise<MigrationResult>`

Rollback all migrations:

```typescript
await runner.reset() // Dangerous! Rolls back everything
```

#### `upTo(targetName): Promise<MigrationResult>`

Run migrations up to a specific one:

```typescript
await runner.upTo('002_create_posts')
// Runs 001 and 002, stops before 003
```

#### `getExecutedMigrations(): Promise<string[]>`

Get list of executed migrations:

```typescript
const executed = await runner.getExecutedMigrations()
```

#### `markAsExecuted(name): Promise<void>`

Manually mark a migration as executed:

```typescript
await runner.markAsExecuted('001_create_users')
```

#### `markAsRolledBack(name): Promise<void>`

Manually mark a migration as rolled back:

```typescript
await runner.markAsRolledBack('001_create_users')
```

### Standalone Functions

#### `setupMigrations(db)`

Manually create the migrations tracking table:

```typescript
import { setupMigrations } from '@kysera/migrations'

await setupMigrations(db)
// Creates migrations table if not exists
```

## Plugin System (v0.5.0+)

### Plugin Interface

Consistent with `@kysera/repository` Plugin interface:

```typescript
interface MigrationPlugin {
  name: string
  version: string
  // Called once when runner is initialized (consistent with repository Plugin.onInit)
  onInit?(runner: MigrationRunner): Promise<void> | void
  beforeMigration?(migration: Migration, operation: 'up' | 'down'): Promise<void> | void
  afterMigration?(
    migration: Migration,
    operation: 'up' | 'down',
    duration: number
  ): Promise<void> | void
  // Unknown error type for consistency with repository Plugin.onError
  onMigrationError?(
    migration: Migration,
    operation: 'up' | 'down',
    error: unknown
  ): Promise<void> | void
}
```

### Built-in Plugins

#### Logging Plugin

```typescript
import { createLoggingPlugin } from '@kysera/migrations'

const loggingPlugin = createLoggingPlugin(console.log)
// or with custom logger
const loggingPlugin = createLoggingPlugin(msg => logger.info(msg))
```

#### Metrics Plugin

```typescript
import { createMetricsPlugin } from '@kysera/migrations'

const metricsPlugin = createMetricsPlugin()

// After running migrations
const metrics = metricsPlugin.getMetrics()
console.log(metrics.migrations)
// [{ name: '001_users', operation: 'up', duration: 45, success: true }, ...]
```

### Creating Custom Plugins

```typescript
const notificationPlugin: MigrationPlugin = {
  name: 'notification-plugin',
  version: '1.0.0',

  // Called when runner is created via createMigrationRunnerWithPlugins()
  async onInit(runner) {
    console.log('Notification plugin initialized')
  },

  async beforeMigration(migration, operation) {
    await slack.send(`Starting ${operation} for ${migration.name}`)
  },

  async afterMigration(migration, operation, duration) {
    await slack.send(`Completed ${migration.name} in ${duration}ms`)
  },

  async onMigrationError(migration, operation, error) {
    // Error is unknown type - handle appropriately
    const message = error instanceof Error ? error.message : String(error)
    await pagerduty.alert(`Migration failed: ${message}`)
  }
}
```

## Error Handling

### MigrationError

Extends `DatabaseError` from `@kysera/core` for consistency:

```typescript
import { MigrationError } from '@kysera/migrations'

try {
  await runner.up()
} catch (error) {
  if (error instanceof MigrationError) {
    console.log('Migration:', error.migrationName)
    console.log('Operation:', error.operation) // 'up' or 'down'
    console.log('Code:', error.code) // 'MIGRATION_UP_FAILED' or 'MIGRATION_DOWN_FAILED'
    console.log('Cause:', error.cause?.message)

    // Serialize for logging
    console.log(error.toJSON())
    // { name, message, code, detail, migrationName, operation, cause }
  }
}
```

### MigrationLockError

Thrown when the migration advisory lock cannot be acquired within `lockTimeoutMs` — usually means another instance is still migrating:

```typescript
import { MigrationLockError } from '@kysera/migrations'

try {
  await runner.up()
} catch (error) {
  if (error instanceof MigrationLockError) {
    // Another migration runner is probably active — retry later,
    // increase lockTimeoutMs, or set advisoryLock: false to bypass (unsafe)
  }
}
```

### BadRequestError

For validation errors (e.g., duplicate migration names):

```typescript
import { BadRequestError, createMigration, createMigrationRunner } from '@kysera/migrations'

try {
  createMigrationRunner(db, [
    createMigration('001_users', async () => {}),
    createMigration('001_users', async () => {}), // Duplicate!
  ])
} catch (error) {
  if (error instanceof BadRequestError) {
    console.log(error.message) // "Duplicate migration name: 001_users"
    console.log(error.code)    // "BAD_REQUEST"
  } else {
    throw error
  }
}
```

### NotFoundError

Uses `NotFoundError` from `@kysera/core`:

```typescript
import { NotFoundError } from '@kysera/migrations'

try {
  await runner.upTo('nonexistent_migration')
} catch (error) {
  if (error instanceof NotFoundError) {
    console.log(error.message) // "Migration not found"
  }
}
```

## Best Practices

### 1. Use Numeric Prefixes

```typescript
// Good - clear ordering
'001_create_users'
'002_create_posts'
'003_add_indexes'

// Bad - no guaranteed order
'create_users'
'create_posts'
```

### 2. Always Provide down() Methods

```typescript
createMigration(
  '001_create_users',
  async db => {
    /* up */
  },
  async db => {
    /* down - always provide this! */
  }
)
```

### 3. Use Metadata for Complex Migrations

```typescript
createMigrationWithMeta('005_big_refactor', {
  description: 'Refactors user permissions system',
  breaking: true, // Will show warning
  tags: ['breaking', 'permissions'],
  up: async db => {
    /* ... */
  }
})
```

### 4. Test with Dry Run First

```typescript
// Preview in production
await runMigrations(db, migrations, { dryRun: true })

// Then run for real
await runMigrations(db, migrations)
```

### 5. Use Transactions for Safety

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true // Each migration wrapped in transaction
})
```

## Migration Script Example

```typescript
// scripts/migrate.ts
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import {
  runMigrations,
  rollbackMigrations,
  getMigrationStatus,
  defineMigrations
} from '@kysera/migrations'

const migrations = defineMigrations({
  // ... your migrations
})

async function main() {
  const db = new Kysely({
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString: process.env.DATABASE_URL })
    })
  })

  const command = process.argv[2]

  try {
    switch (command) {
      case 'up':
        console.log('Running migrations...')
        const upResult = await runMigrations(db, migrations)
        console.log(`Executed: ${upResult.executed.length} migrations`)
        break

      case 'down':
        const steps = parseInt(process.argv[3] || '1')
        console.log(`Rolling back ${steps} migration(s)...`)
        await rollbackMigrations(db, migrations, steps)
        break

      case 'status':
        await getMigrationStatus(db, migrations)
        break

      case 'dry-run':
        console.log('Dry run mode...')
        await runMigrations(db, migrations, { dryRun: true })
        break

      default:
        console.log('Usage: pnpm migrate [up|down|status|dry-run] [steps]')
    }
  } finally {
    await db.destroy()
  }
}

main()
```

```json
// package.json
{
  "scripts": {
    "migrate": "tsx scripts/migrate.ts up",
    "migrate:down": "tsx scripts/migrate.ts down",
    "migrate:status": "tsx scripts/migrate.ts status",
    "migrate:dry-run": "tsx scripts/migrate.ts dry-run"
  }
}
```

## Multi-Database Support

### PostgreSQL

```typescript
createMigration('001_create_users', async db => {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(db.fn('now')))
    .execute()
})
```

### MySQL

```typescript
createMigration('001_create_users', async db => {
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => col.primaryKey().autoIncrement())
    .addColumn('created_at', 'datetime', col => col.notNull().defaultTo(db.fn('now')))
    .execute()
})
```

### SQLite

```typescript
createMigration('001_create_users', async db => {
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => col.primaryKey().autoIncrement())
    .addColumn('created_at', 'text', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
})
```

## Implementation Details

### Version File Fallback Pattern

The migration system uses a robust version file fallback pattern to ensure compatibility across different build environments:

1. **Primary:** Try to load `version.ts` (development/source code)
2. **Fallback:** Try to load `version.js` (compiled/production code)
3. **Default:** Use `'0.0.0-dev'` if both fail

This pattern ensures migrations work correctly in both development and production environments without requiring specific build configurations.

## Changelog

### v0.5.1

- **Breaking** `MigrationError` now extends `DatabaseError` from `@kysera/core` with `code` property
- **Breaking** `onMigrationError` hook now receives `error: unknown` (consistent with repository Plugin)
- **Breaking** `createMigrationRunnerWithPlugins()` is now async (returns `Promise<MigrationRunnerWithPlugins>`)
- **Added** `onInit` hook to `MigrationPlugin` interface (consistent with repository Plugin)
- **Added** `MigrationErrorCode` type export
- **Added** `MigrationDefinition` and `MigrationDefinitions` type exports
- **Added** `MigrationRunnerWithPluginsOptions` interface export
- **Added** `DatabaseError` and `BadRequestError` re-exports from `@kysera/core`
- **Added** Version file fallback pattern for cross-environment compatibility
- **Changed** Validation errors now throw `BadRequestError` instead of generic `Error`

### v0.5.0

- **Added** `@kysera/core` integration with typed errors
- **Added** `MigrationWithMeta` support with description, breaking flag, tags
- **Added** `defineMigrations()` for object-based syntax
- **Added** `runMigrations()`, `rollbackMigrations()`, `getMigrationStatus()` one-liners
- **Added** `MigrationResult` return type for all operations
- **Added** Plugin system with `MigrationPlugin` interface
- **Added** Built-in `createLoggingPlugin()` and `createMetricsPlugin()`
- **Added** `MigrationError` class for better error handling
- **Added** Duplicate migration name validation
- **Added** `useTransactions` option for transaction wrapping
- **Added** `stopOnError` option for error handling control
- **Fixed** Inconsistent dry run behavior in `reset()` and `upTo()`
- **Fixed** `MigrationStatus` now includes `total` count

### v0.4.1

- Initial release

## Related Packages

- [`@kysera/core`](../core) - Core utilities and error handling
- [`@kysera/repository`](../repository) - Repository pattern implementation
- [`@kysera/audit`](../audit) - Audit logging plugin
- [`@kysera/soft-delete`](../soft-delete) - Soft delete plugin
- [`@kysera/timestamps`](../timestamps) - Automatic timestamp management

### Atomic migration batches

Use `useTransactions: true, transactionMode: 'batch', stopOnError: true` to commit
an entire `up`, `upTo`, `down` or `reset` operation together. The runner takes the
advisory lock, starts one transaction on that same connection, and commits all
schema and history changes before releasing the lock. A failed migration rolls
back the whole batch; after-migration plugin hooks run only after commit. An
after-hook failure still reports `MigrationHookError` with `applied: true`.

The default `transactionMode: 'migration'` commits each migration separately.
Batch mode refuses MySQL (implicit DDL commits) and a caller-owned transaction;
it requires a root Kysely handle and `stopOnError: true`. Dry runs remain read-only.
Long batches hold locks longer, so choose this mode only when whole-batch
atomicity is part of the application's deployment contract.

## License

MIT
