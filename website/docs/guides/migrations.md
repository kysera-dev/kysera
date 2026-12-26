---
title: Migrations
description: Database migration strategies
---

# Migrations {#migrations}

Best practices for database migrations with Kysera.

## Execution and recovery contract {#execution-and-recovery-contract}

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

## Creating Migrations {#creating-migrations}

### Using CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Manual Creation {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Migration Patterns {#migration-patterns}

### Creating Tables {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Adding Columns {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Modifying Columns {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Adding Indexes {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Adding Foreign Keys {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Running Migrations {#running-migrations}

### Using API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Concurrent Deployments (Advisory Lock) {#concurrent-deployments-advisory-lock}

Two application instances migrating at once would both see the same pending
list and run every migration twice. Since v0.9 the runner serializes
concurrent runs with a database advisory lock (enabled by default):

- **PostgreSQL** — `pg_try_advisory_lock` polled until `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — no-op (single-writer by design)
- **MSSQL** — not supported yet (no-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

If the lock cannot be acquired in time, `up()`/`down()` throw
`MigrationLockError` — another runner is probably still migrating.

### Using CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Advanced {#advanced}

### Defining Migrations with Helpers {#defining-migrations-with-helpers}

`createMigration` and `createMigrationWithMeta` build migration objects; `defineMigrations` turns an object literal into an array of migrations with metadata:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Partial Runs and Baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Runner Plugins {#runner-plugins}

`MigrationRunnerWithPlugins` calls lifecycle hooks (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) around each migration. Two plugins ship with the package:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Custom plugins implement the `MigrationPlugin` interface:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Safe Migrations {#safe-migrations}

### Non-Destructive Changes {#non-destructive-changes}

Safe to run in production without downtime:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Destructive Changes {#destructive-changes}

Require careful planning:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Safe Patterns for Destructive Changes {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Best Practices {#best-practices}

### 1. One Change Per Migration {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Always Include Down Migration {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Use Transactions (When Possible) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Test Migrations {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Use Dry Run First {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Back Up Before Production Migrations {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Atomic migration batches {#atomic-migration-batches}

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

### PostgreSQL schema resolution {#postgresql-schema-resolution}

The history adapter resolves unqualified journal names through the connection's
`search_path`, including fallback to later schemas. Set `schema` explicitly when
the journal must live in a fixed schema. Inspection and writes resolve the same
relation, so a tenant journal is not confused with a public journal.
