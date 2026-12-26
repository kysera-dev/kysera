---
title: "审计"
description: "Kysera 审计日志插件"
slug: "/zh/docs/plugins/audit"
locale: "zh"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# 审计插件 {#audit-plugin}

通过全面的审计日志自动追踪数据库变更。这是一个**Repository 级插件**：它通过 `extendRepository()` 包装 Repository 的变更方法来实现功能，且没有查询拦截器——只有通过 Repository 执行的变更操作才会被审计。

## 安装 {#installation}

```bash
npm install @kysera/audit
```

## 基本用法 {#basic-usage}

### 配合 Repository 模式使用 {#with-repository-pattern}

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

### 直接通过 Executor 写入不会被审计 {#direct-executor-writes-are-not-audited}

该插件没有 `interceptQuery` 钩子——审计仅发生在 Repository 方法的包装器中。直接在 executor 上发起的写入（或来自 DAL 变更的写入）会正常执行，但**不会产生任何审计日志条目**。这是静默发生的：操作不会报错，该行记录只是不会出现在审计追踪中。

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
如果完整的审计追踪至关重要，请将**所有变更操作**都路由到 Repository 执行，而仅将直接 executor/DAL 用法保留给读取操作。
:::

## 配置 {#configuration}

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

### 配置示例 {#configuration-examples}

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

## 审计日志结构 {#audit-log-structure}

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

## 新增方法 {#added-methods}

| 方法                                | 描述                                    | 返回值                  |
| ------------------------------------- | ---------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | 获取实体的变更历史               | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | `getAuditHistory` 的别名                      | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | 获取特定审计日志条目（原始格式）             | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | 使用过滤条件查询整张表的审计日志 | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | 某用户对此 Repository 对应表所做的变更 | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | 将实体恢复到之前的状态               | `T`                      |

:::info{title="解析后与原始数据对比"}
历史记录查询方法返回 `ParsedAuditLogEntry[]`。它们同时支持 JSON 文本以及由数据库驱动解码的对象。`restoreFromAudit()` 会还原这两种格式中带标签的日期（Date）和大整数（BigInt）。`getAuditLog()` 返回原始行记录，默认文本列为字符串，原生 JSON 列则为驱动特定的值。
:::

## 查询审计日志 {#querying-audit-logs}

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

### 全表查询 {#table-wide-queries}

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

### 用户操作追踪 {#user-activity-tracking}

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

### 过滤条件类型 {#filter-types}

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

## 从审计日志恢复 {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

具体行为取决于审计条目中记录的操作类型：

| 条目操作类型 | 恢复行为                                                       |
| --------------- | ---------------------------------------------------------------------- |
| `UPDATE`        | 通过受审计的更新操作将实体还原为 `old_values`。即使该行在受审计的变更之后已被软删除也同样适用——该更新会通过带有 `includeDeleted` 作用域的 executor 重新派发。 |
| `DELETE`        | 通过受审计的创建操作从 `old_values` 重新创建实体。          |
| `INSERT`        | 抛出 `AuditRestoreError`——该实体已存在，没有可还原的先前状态。 |

恢复操作会通过受审计的创建/更新路径执行，因此它会生成一条新的审计条目，并且与其他变更一样具有原子性。

## 数据库模式 {#database-schema}

在 `onInit` 期间，插件会检查 `auditTable`（默认为 `audit_logs`）。它会保持现有表不变；如果表不存在，则会创建一个自增整数主键（在 PostgreSQL 上为 `GENERATED BY DEFAULT AS IDENTITY`，在 MySQL 上为 `AUTO_INCREMENT`）以及用于审计字段的 `TEXT` 列，并且不会创建任何二级索引。

在 MySQL 上，请**在开启事务之前**在数据库上初始化该插件，或者在迁移脚本中创建该表。MySQL 的 DDL 会隐式提交挂起的写入。在事务内部进行初始化时，插件会拒绝创建缺失的表，但可以接受已存在的表。

手动创建表是可选的——当你希望使用数据库原生类型（例如 PostgreSQL 上的 `JSONB`）或由迁移系统来管理表结构时，可以手动创建：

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

## 事务支持 {#transaction-support}

审计日志具有事务感知能力：

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### 显式事务之外的原子性 {#atomicity-outside-explicit-transactions}

当变更操作在**根 executor** 上运行时（未开启事务），插件会在一个隐式事务中重新派发该操作并重新应用完整的插件链，从而使变更操作及其审计条目**一起**提交或回滚。

- **在显式事务内部**：调用方已经控制了原子性——变更操作与审计条目会在同一事务中写入。
- **隐式事务不可用时**（例如 Repository 无法在事务上重建）：插件会回退为尽最大努力的顺序记录——先执行变更，随后写入审计条目。

## 批量操作优化 {#bulk-operation-optimization}

:::tip{title="性能优化（v0.7.3）"}
审计插件针对批量操作进行了显著的性能优化，对于大批量操作，相比朴素实现可获得**约 100 倍的速度提升**。
:::

审计插件通过使用批量 INSERT 来写入所有审计条目，从而优化批量操作：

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

### 性能对比 {#performance-comparison}

| 方案 | 100 条记录 | 查询次数 |
| -------- | ----------- | ----------- |
| **旧方案（N+1）** | 100 次 INSERT 查询 | 约 102 次查询 |
| **新方案（批量）** | 1 次批量 INSERT | 约 3 次查询 |
| **提升效果** | **约快 100 倍** | **查询减少约 97%** |

### 已优化的方法 {#optimized-methods}

审计插件使用批量审计日志记录包装了基础 Repository 的批量方法：

- `bulkCreate(inputs)` - 单次批量 INSERT 写入审计条目
- `bulkUpdate(updates)` - 批量获取旧值，批量审计 INSERT
- `bulkDelete(ids)` - 批量删除前探测（同时捕获旧值），批量审计 INSERT

:::warning{title="createMany / updateMany 不会被审计"}
`createMany()` 和 `updateMany()` 由**时间戳插件（timestamps plugin）**添加，它们直接通过 executor 写入——从不经过审计包装器，因此不会产生审计条目。如需受审计的批量写入，请使用 `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`。
:::

### 与其他插件共享行读取（v0.10+） {#shared-row-fetch-with-other-plugins-v010}

`update()`、`delete()` 和 `bulkUpdate()` 的旧值读取会通过 `@kysera/core` 中的**单次操作行缓存（per-operation row cache）**执行，并经由原始 db（绕过插件拦截）读取行数据。当与 `@kysera/rls` 叠加使用时，一次受保护的变更操作现在只需发出一次共享的预读取 SELECT——审计的旧值捕获与 RLS 的值策略检查会复用同一行数据——而不是每个插件各执行一次 SELECT。该缓存的作用域严格限定在单次 Repository 调用内，绝不会跨调用复用。

由于审计条目仅在变更操作实际成功时才会写入（成功写入的行在变更时必然已经满足所有 SQL 级收敛条件——RLS 过滤器、软删除谓词等），将读取切换为原始 db 并不会改变最终写入哪些审计条目。在先检查后执行的竞态窗口中，捕获到的 `old_values` 现在会是该行真正的变更前镜像，而不是因被过滤而得到的 `null`。

### 软删除操作覆盖 {#soft-delete-operation-coverage}

当软删除插件（soft-delete plugin）扩展同一个 Repository 时（它具有更高优先级，会先运行），审计插件也会包装它的方法：

| 方法                                   | 审计记录类型 |
| ---------------------------------------- | ---------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`   |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`   |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`   |

这些条目的旧值是通过带有 `includeDeleted` 作用域的 executor 捕获的，因此被软删除过滤器隐藏的行（如还原或硬删除的目标行）仍可被读取用于生成审计条目——同时其他所有插件（RLS 等）保持启用状态。对于 `softDelete(id)` 和 `restore(id)`，该读取同样会经过单次操作行缓存：软删除插件自身的 `restore()` 存在性探测具有相同的可见性并会复用该缓存（一次共享 SELECT 替代两次）。

## 特定数据库插件 {#database-specific-plugins}

为获得最佳兼容性，请使用特定数据库的审计插件：

:::info{title="自动方言检测"}
自 v0.8.7 起，`auditPlugin()` 会通过 `@kysera/core` 中的 `detectDialect()` 自动检测数据库方言，并为每种数据库正确格式化时间戳。特定方言的变体已被弃用。
:::

| 数据库   | 插件                     | 说明                            |
| ---------- | -------------------------- | -------------------------------- |
| 所有        | `auditPlugin()`            | 自动检测方言，正确格式化时间戳 |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **已弃用** — 请使用 `auditPlugin()` |
| MySQL      | ~~`auditPluginMySQL()`~~      | **已弃用** — 请使用 `auditPlugin()` |
| SQLite     | ~~`auditPluginSQLite()`~~     | **已弃用** — 请使用 `auditPlugin()` |

### 推荐用法（所有数据库） {#recommended-usage-all-databases}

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

### 已弃用的特定数据库变体 {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
目前所有特定数据库插件都使用相同的核心实现，并配备适配各自数据库的时间戳格式。通用的 `auditPlugin()` 同样适用于所有数据库。保留特定数据库变体是为了未来的优化以及显式的类型清晰度。
:::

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
    userAgent: request.headers['user-agent']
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

## 另请参阅 {#see-also}

- [@kysera/audit API 参考](/zh/docs/api/audit)
- [时间戳插件指南](/zh/docs/plugins/timestamps)
