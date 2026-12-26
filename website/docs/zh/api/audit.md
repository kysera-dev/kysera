---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "审计日志插件 API 参考"
slug: "/zh/docs/api/audit"
locale: "zh"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

适用于 Kysera 的审计日志插件——通过全面的审计日志自动追踪所有数据库变更。

## 安装 {#installation}

```bash
npm install @kysera/audit
```

## 概述 {#overview}

| 指标 | 值 |
| --- | --- |
| **包体积** | ~8 KB（压缩后） |
| **依赖** | @kysera/core |
| **对等依赖** | @kysera/executor, kysely >=0.29.0, @kysera/repository（可选）, zod（可选） |

## 导出 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| 导出 | 用途 |
| --- | --- |
| `AuditTimestamp` | 审计时间戳可以是 Date 或字符串 |

## auditPlugin {#auditplugin}

创建一个审计日志插件实例。

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### 配置示例 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Repository 方法 {#repository-methods}

当 Repository 通过审计插件扩展后，会新增以下方法：

### AuditRepositoryExtensions 接口 {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

获取特定实体的变更历史记录。

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**参数：**

- `entityId` - 实体的主键
- `options.limit` - 最大返回条数
- `options.offset` - 要跳过的条数

**返回值：** 已解析的审计日志条目数组，按最新时间优先排序。`old_values`、`new_values` 和 `metadata` 字段支持 JSON 文本或驱动解码后的对象。

**示例：**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

`getAuditHistory` 的别名。

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

获取单条指定的审计日志记录。

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**参数：**

- `auditId` - 审计日志条目的 ID

**返回值：** 审计日志条目或 null

**示例：**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

获取当前表的所有审计日志，支持可选过滤条件。

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**参数：**

- `filters` - 可选的查询过滤条件

**返回值：** 匹配过滤条件的已解析审计日志条目数组

**示例：**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

获取指定用户在当前表中执行的所有变更记录。

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**参数：**

- `userId` - 要查询其变更记录的用户 ID（字符串）
- `options.limit` - 最大返回条数
- `options.offset` - 要跳过的条数

**返回值：** 该用户的已解析审计日志条目数组

**示例：**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

根据审计日志条目将实体恢复到先前的状态。

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**参数：**

- `auditId` - 用于恢复的审计日志条目 ID

**返回值：** 恢复后的实体

**不同操作类型的行为：**

- `UPDATE` 条目 — 将实体更新回该条目的 `old_values`，从而撤销此次变更。即使该行在此次受审计的更新之后被软删除，此操作依然有效。恢复操作会通过受审计的 `update()` 执行，因此会为其写入一条新的审计日志。
- `DELETE` 条目 — 通过受审计的 `create()` 根据 `old_values` 重新创建实体，并记录一条新的 INSERT 条目。
- `INSERT` 条目 — 无法恢复（实体已存在）；会抛出 `AuditRestoreError`。

**抛出异常：**

- `NotFoundError` — 不存在指定 ID 的审计日志条目
- `AuditMissingValuesError` — 该条目没有 `old_values`（或无法解析）
- `AuditRestoreError` — 条目为 INSERT 类型、`old_values` 中缺少主键，或 Repository 缺少所需的 `create`/`update` 方法

上述三个错误类均从 `@kysera/core` 导出。

**示例：**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

审计日志条目的数据结构。

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` 的类型为普通 `string`（没有导出的 `AuditOperation` 类型）；插件会写入常规值 `'INSERT'`、`'UPDATE'` 和 `'DELETE'`。

## AuditFilters {#auditfilters}

用于查询审计日志的过滤条件。

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

无论数据库驱动返回的是 JSON 文本还是已解码的对象，查询方法（`getAuditHistory`、`getAuditLogs`、`getTableAuditLogs`、`getUserChanges`）都会返回 `ParsedAuditLogEntry[]`，其中的 `old_values`、`new_values` 和 `metadata` 均为对象或 `null`。

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**注意** — `getAuditLog(auditId)` 返回的是原始行数据。`AuditLogEntry` 类型描述的是默认的文本列格式。对于原生 JSON 列，驱动可能会返回对象。如需获取一致的已解析值，请使用历史记录查询方法。

### BigInt 和 Date 序列化 {#bigint-and-date-serialization}

`old_values` 和 `new_values` 会序列化为 JSON 存储。对于 JSON 原生无法表示的值，会以带标签的形式写入，并在调用 `restoreFromAudit()` 时透明地还原：

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

在恢复时，带标签的日期会还原为 `Date` 对象，带标签的 BigInt 会还原为 `bigint` 值——而不会退化为字符串（Date）或在序列化时抛出异常（BigInt）。

## 自动审计日志 {#automatic-audit-logging}

插件会自动记录 INSERT、UPDATE 和 DELETE 操作的变更：

### INSERT 时 {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### UPDATE 时 {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### DELETE 时 {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## 工作原理 {#how-it-works}

该插件**没有查询拦截器**——它完全通过 `extendRepository()` 钩子工作。创建 Repository 时，插件会包装其变更方法（`create`、`update`、`delete`、它们的批量变体，以及在存在时包装软删除相关方法），使每次调用都能捕获旧值/新值并写入审计条目：

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

由于插件包装的是 Repository 方法而非拦截底层查询，直接通过执行器或 DAL 执行的变更（`executor.updateTable(...)`、原生 Kysely 查询）**不会**被审计——只有 Repository 方法会被审计。

## 配合插件容器使用 {#usage-with-plugin-container}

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

## 特定数据库插件（已弃用） {#database-specific-plugins-deprecated}

:::warning{title="已弃用"}
自 v0.8.7 起，`auditPlugin()` 会自动检测数据库方言并正确格式化时间戳。请在所有数据库中使用 `auditPlugin()`。`auditPluginPostgreSQL`、`auditPluginMySQL` 和 `auditPluginSQLite` 只是简单调用 `auditPlugin()` 的轻量别名——它们本身不包含任何特定于方言的行为。
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## 数据库表结构 {#database-schema}

:::info{title="自动建表"}
在 `onInit` 期间，插件会检查 `auditTable`（默认为 `audit_logs`）。对于已存在的表，插件会保持其不变；对于缺失的表，它会创建一个自增整数主键（PostgreSQL 上为 `GENERATED BY DEFAULT AS IDENTITY`，MySQL 上为 `AUTO_INCREMENT`）以及用于审计字段的 `TEXT` 列，并且不会创建任何二级索引。

在 MySQL 上，请务必在**开启事务之前**在数据库上初始化该插件，或者在迁移脚本中提前创建该表。MySQL 的 DDL 语句会隐式提交挂起的写操作。在事务内部初始化插件时，系统会拒绝创建缺失的表，仅接受已存在的表。
:::

如需使用原生 JSON 列或索引，可参考以下可选的迁移表结构。如果您的应用中已经存在结构不同的 `audit_logs` 表，请选择一个不同的 `auditTable` 名称。

```sql
-- PostgreSQL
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

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## 事务支持 {#transaction-support}

审计日志能够感知事务：

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### 原子审计记录（v0.9） {#atomic-audit-entries-v09}

自 v0.9 起，在**根执行器**（任何事务之外）上执行的变更操作会通过一个隐式事务重新分派，从而使变更操作及其审计条目一同提交或回滚。如果 Repository 无法重新绑定到事务（例如没有 `withTransaction` 的自定义 Repository 结构），插件会回退为尽力而为的顺序写入——即先提交变更，再写入审计条目。在显式事务内部，两次写入会直接加入该事务，由调用方控制原子性。

## 批量操作优化 {#bulk-operation-optimization}

审计插件对批量操作进行了优化：

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## TypeScript 类型 {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

该包未导出 `AuditRepository` 类型——请将 `AuditRepositoryExtensions<T>` 接口与您的 Repository 类型组合使用：

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## 最佳实践 {#best-practices}

### 1. 将审计表排除在审计之外 {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. 包含请求上下文 {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. 对大型审计表进行分区 {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. 归档旧审计日志 {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. 为常见查询添加索引 {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## 性能考量 {#performance-considerations}

### 内存管理 {#memory-management}

- 每次操作都会捕获旧值/新值
- 如不需要，可设置 `captureOldValues: false`
- 如不需要，可设置 `captureNewValues: false`

### 查询优化 {#query-optimization}

- 批量操作使用单次查询获取旧值
- 审计条目采用批量插入
- 在 `(table_name, entity_id)` 上建立索引至关重要

### 存储增长 {#storage-growth}

- 审计日志会随每次变更持续增长
- 请提前规划归档或表分区策略
- 考虑为旧条目设置 TTL 策略

## 与其他插件组合使用 {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### 软删除覆盖 {#soft-delete-coverage}

当软删除插件与审计插件同时安装时，软删除插件的方法同样会被审计：

- `softDelete()` 和 `restore()`（以及 `softDeleteMany()` / `restoreMany()`）会被记录为 `UPDATE` 条目——它们本质上是对 `deleted_at` 列的状态变更
- `hardDelete()` 和 `hardDeleteMany()` 会被记录为 `DELETE` 条目
- 旧值通过包含 `includeDeleted` 作用域的执行器获取，因此即使目标行已被软删除（例如对不可见行执行 `restore()` 或 `hardDelete()`），审计条目依然完整

## Schema 验证（可选） {#schema-validation-optional}

审计插件提供了用于配置验证的可选 Zod Schema，适用于 CLI 工具、配置文件解析以及运行时验证。

:::info{title="独立导出"}
Schema 从 `@kysera/audit/schema` 导出，以保持 Zod 作为可选依赖。即使未安装 Zod，主入口 `@kysera/audit` 也能正常使用。
:::

### AuditOptionsSchema {#auditoptionsschema}

用于验证 `AuditOptions` 配置的 Zod Schema。

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Schema 字段 {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### 类型推断 {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## 另请参阅 {#see-also}

- [审计插件指南](/zh/docs/plugins/audit)
- [@kysera/repository](/zh/docs/api/repository)
- [@kysera/soft-delete](/zh/docs/api/soft-delete)
