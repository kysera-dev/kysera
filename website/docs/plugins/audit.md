---
title: Audit
description: Audit logging plugin for Kysera
---

# Audit Plugin {#audit-plugin}

Automatically track database changes with comprehensive audit logging. This is a **repository-level plugin**: it works by wrapping repository mutation methods via `extendRepository()` and has no query interceptor — only mutations made through repositories are audited.

## Installation {#installation}

```bash
npm install @kysera/audit
```

## Basic Usage {#basic-usage}

### With Repository Pattern {#with-repository-pattern}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

### Direct Executor Writes Are NOT Audited {#direct-executor-writes-are-not-audited}

The plugin has no `interceptQuery` hook — auditing happens only in the repository method wrappers. A write issued directly on the executor (or from a DAL mutation) executes normally but produces **no audit log entry**. This is silent: nothing fails, the row simply never appears in the audit trail.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
If a complete audit trail matters, route **every mutation** through a repository and keep direct executor/DAL usage for reads.
:::

## Configuration {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Configuration Examples {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Audit Log Structure {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Added Methods {#added-methods}

| Method                                | Description                                    | Returns                  |
| ------------------------------------- | ---------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Get change history for an entity               | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias for getAuditHistory                      | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Get specific audit log entry (raw)             | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Query audit logs across the table with filters | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Changes made by a user to this repository's table | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Restore entity to previous state               | `T`                      |

:::info{title="Parsed vs Raw"}
History methods return `ParsedAuditLogEntry[]`. They accept both JSON text and objects decoded by the database driver. `restoreFromAudit()` revives tagged dates and big integers in either format. `getAuditLog()` returns the raw row, with strings for the default text columns or driver-specific values for native JSON columns.
:::

## Querying Audit Logs {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Table-Wide Queries {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### User Activity Tracking {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Filter Types {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Restoring from Audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

What happens depends on the operation recorded in the audit entry:

| Entry operation | Restore behavior                                                       |
| --------------- | ---------------------------------------------------------------------- |
| `UPDATE`        | Reverts the entity to `old_values` via an audited update. Works even if the row was soft-deleted after the audited change — the update is re-dispatched through an `includeDeleted`-scoped executor. |
| `DELETE`        | Re-creates the entity from `old_values` via an audited create.          |
| `INSERT`        | Throws `AuditRestoreError` — the entity already exists; there is no previous state to revert to. |

The restore runs through the audited create/update path, so it produces a new audit entry and is atomic like any other mutation.

## Database Schema {#database-schema}

During `onInit`, the plugin checks `auditTable` (default `audit_logs`). It leaves existing tables unchanged. For a missing table it creates a generated integer primary key (`GENERATED BY DEFAULT AS IDENTITY` on PostgreSQL, `AUTO_INCREMENT` on MySQL) and `TEXT` columns for the audit fields. It creates no secondary indexes.

On MySQL, initialize the plugin on the database **before opening a transaction**, or create the table in a migration. MySQL DDL implicitly commits pending writes. Initialization inside a transaction refuses to create a missing table and accepts an existing one.

Creating the table manually is optional — do it when you want database-native types (e.g. `JSONB` on PostgreSQL) or when your migration system should own the schema:

```sql
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);
```

## Transaction Support {#transaction-support}

Audit logs are transaction-aware:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomicity Outside Explicit Transactions {#atomicity-outside-explicit-transactions}

When a mutation runs on the **root executor** (no transaction open), the plugin re-dispatches it inside an implicit transaction with the full plugin chain re-applied, so the mutation and its audit entry commit or roll back **together**.

- **Inside an explicit transaction**: the caller already controls atomicity — mutation and audit entry are written on the same transaction.
- **Implicit transaction unavailable** (e.g. the repository cannot be rebuilt on a transaction): the plugin falls back to best-effort sequential logging — mutation first, audit entry after.

## Bulk Operation Optimization {#bulk-operation-optimization}

:::tip{title="Performance Optimizations (v0.7.3)"}
The audit plugin includes significant performance optimizations for batch operations, achieving **~100x faster** execution for large batches compared to naive implementations.
:::

The audit plugin optimizes bulk operations using batch INSERT for all audit entries:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Performance Comparison {#performance-comparison}

| Approach | 100 records | Query Count |
| -------- | ----------- | ----------- |
| **Old (N+1)** | 100 INSERT queries | ~102 queries |
| **New (batch)** | 1 batch INSERT | ~3 queries |
| **Improvement** | **~100x faster** | **~97% fewer queries** |

### Optimized Methods {#optimized-methods}

The audit plugin wraps the base repository's bulk methods with batch audit logging:

- `bulkCreate(inputs)` - Single batch INSERT for audit entries
- `bulkUpdate(updates)` - Batch fetch old values, batch audit INSERT
- `bulkDelete(ids)` - Batch pre-delete probe (also captures old values), batch audit INSERT

:::warning{title="createMany / updateMany are NOT audited"}
`createMany()` and `updateMany()` are added by the **timestamps plugin** and write through the executor directly — they never pass through the audit wrappers, so they produce no audit entries. For audited bulk writes, use `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Shared Row Fetch with Other Plugins (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

The old-values fetch for `update()`, `delete()` and `bulkUpdate()` runs
through the **per-operation row cache** in `@kysera/core` and reads the row
via the raw db (plugin interception bypassed). Stacked with `@kysera/rls`,
one guarded mutation now issues a single shared pre-fetch SELECT — audit's
old-values capture and RLS's value-policy check reuse the same row — instead
of one SELECT per plugin. The cache is scoped to exactly one repository call
and is never reused across calls.

Because audit entries are only written when the mutation actually succeeded
(a row that succeeded matched every SQL-level narrowing — RLS filters,
soft-delete predicate — at mutation time), switching the fetch to the raw db
does not change which entries are written. In check-then-act race windows the
captured `old_values` are now the row's true pre-image rather than
`null`-when-filtered.

### Soft-Delete Operation Coverage {#soft-delete-operation-coverage}

When the soft-delete plugin extends the same repository (it runs first — higher priority), the audit plugin wraps its methods too:

| Method                                   | Audited As |
| ---------------------------------------- | ---------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`   |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`   |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`   |

Old values for these entries are captured through an `includeDeleted`-scoped executor, so rows hidden by the soft-delete filter (a restore or hard-delete target) can still be read for the audit entry — every other plugin (RLS, ...) stays active. For `softDelete(id)` and `restore(id)` this fetch also goes through the per-operation row cache: soft-delete's own `restore()` existence probe has identical visibility and reuses it (one shared SELECT instead of two).

## Database-Specific Plugins {#database-specific-plugins}

For optimal compatibility, use the database-specific audit plugin:

:::info{title="Auto-Dialect Detection"}
Since v0.8.7, `auditPlugin()` automatically detects the database dialect via `detectDialect()` from `@kysera/core` and formats timestamps appropriately for each database. The dialect-specific variants are deprecated.
:::

| Database   | Plugin                     | Notes                            |
| ---------- | -------------------------- | -------------------------------- |
| All        | `auditPlugin()`            | Auto-detects dialect, formats timestamps correctly |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Deprecated** — use `auditPlugin()` |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Deprecated** — use `auditPlugin()` |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Deprecated** — use `auditPlugin()` |

### Recommended Usage (All Databases) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Deprecated Database-Specific Variants {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
All database-specific plugins currently use the same core implementation with database-appropriate timestamp formatting. The generic `auditPlugin()` also works across all databases. The database-specific variants are provided for future optimizations and explicit type clarity.
:::

## Best Practices {#best-practices}

### 1. Exclude Audit Table from Auditing {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Include Request Context {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Partition Large Audit Tables {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Archive Old Audit Logs {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## See Also {#see-also}

- [@kysera/audit API Reference](/docs/api/audit)
- [Timestamps Plugin Guide](/docs/plugins/timestamps)
