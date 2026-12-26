---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "稽核日誌外掛程式 API 參考"
slug: "/zh-tw/docs/api/audit"
locale: "zh-tw"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

適用於 Kysera 的稽核日誌外掛程式 — 透過完整的稽核日誌記錄自動追蹤所有資料庫變更。

## 安裝 {#installation}

```bash
npm install @kysera/audit
```

## 概覽 {#overview}

| 指標 | 值 |
| --------------------- | --------------------------------------------------------------------------------- |
| **套件大小** | 約 8 KB（壓縮後） |
| **相依套件** | @kysera/core |
| **同級相依套件** | @kysera/executor、kysely >=0.29.0、@kysera/repository（選用）、zod（選用） |

## 匯出 {#exports}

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

| 匯出項目 | 用途 |
| --- | --- |
| `AuditTimestamp` | 稽核時間戳記可以是 Date 或字串 |

## auditPlugin {#auditplugin}

建立稽核日誌外掛程式執行個體。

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

### 設定範例 {#configuration-examples}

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

當 Repository 透過稽核外掛程式擴充時，會新增以下方法：

### AuditRepositoryExtensions 介面 {#auditrepositoryextensions-interface}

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

取得特定實體的變更歷史記錄。

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**參數：**

- `entityId` - 實體的主鍵
- `options.limit` - 筆數上限
- `options.offset` - 跳過的筆數

**回傳值：** 已解析的稽核日誌項目陣列，依最新時間排序。無論驅動程式回傳 JSON 文字或已解碼的物件，`old_values`、`new_values` 與 `metadata` 欄位皆可接受。

**範例：**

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

`getAuditHistory` 的別名。

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

取得特定的稽核日誌項目。

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**參數：**

- `auditId` - 稽核日誌項目的 ID

**回傳值：** 該稽核日誌項目或 null

**範例：**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

取得該資料表的所有稽核日誌，並可搭配選用的篩選條件。

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**參數：**

- `filters` - 查詢的選用篩選條件

**回傳值：** 符合篩選條件的已解析稽核日誌項目陣列

**範例：**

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

取得特定使用者在此資料表上執行的所有變更。

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**參數：**

- `userId` - 要擷取變更的使用者 ID（字串）
- `options.limit` - 筆數上限
- `options.offset` - 跳過的筆數

**回傳值：** 該使用者的已解析稽核日誌項目陣列

**範例：**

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

根據稽核日誌項目將實體還原至先前的狀態。

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**參數：**

- `auditId` - 要作為還原依據的稽核日誌項目 ID

**回傳值：** 已還原的實體

**依操作類型區分的行為：**

- `UPDATE` 項目 — 實體會更新回該項目的 `old_values`，還原該次變更。即使該資料列在稽核的更新之後遭到軟刪除，此操作依然有效。還原會透過受稽核的 `update()` 執行，因此系統會為其寫入一筆新的稽核項目。
- `DELETE` 項目 — 會透過受稽核的 `create()` 從 `old_values` 重新建立實體，並記錄一筆新的 INSERT 項目。
- `INSERT` 項目 — 無法還原（實體已存在）；將擲出 `AuditRestoreError`。

**擲出錯誤：**

- `NotFoundError` — 找不到具有指定 ID 的稽核日誌項目
- `AuditMissingValuesError` — 該項目沒有 `old_values`（或無法解析）
- `AuditRestoreError` — 對象為 INSERT 項目、`old_values` 中缺少主鍵，或 Repository 缺少所需的 `create`/`update` 方法

上述三個錯誤類別皆從 `@kysera/core` 匯出。

**範例：**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

稽核日誌項目的結構。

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

`operation` 的型別為一般的 `string`（並沒有匯出 `AuditOperation` 型別）；外掛程式會寫入慣用的 `'INSERT'`、`'UPDATE'` 與 `'DELETE'` 值。

## AuditFilters {#auditfilters}

用於查詢稽核日誌的篩選條件。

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

查詢方法（`getAuditHistory`、`getAuditLogs`、`getTableAuditLogs`、`getUserChanges`）會回傳 `ParsedAuditLogEntry[]`，其中無論驅動程式回傳的是 JSON 文字還是已解碼的物件，`old_values`、`new_values` 與 `metadata` 皆為物件或 `null`。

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

**注意** — `getAuditLog(auditId)` 會回傳原始資料列。`AuditLogEntry` 型別描述預設的文字欄位。驅動程式可能會針對原生 JSON 欄位回傳物件。請使用歷史記錄方法以取得一致的已解析值。

### BigInt 與 Date 序列化 {#bigint-and-date-serialization}

`old_values` 與 `new_values` 會以 JSON 格式儲存。JSON 無法原生表示的值會以帶標籤的形式寫入，並由 `restoreFromAudit()` 透明地還原：

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

還原時，帶標籤的日期會變回 `Date` 物件，帶標籤的 BigInt 會變回 `bigint` 值，而不會退化成字串（Date）或在序列化期間擲出錯誤（BigInt）。

## 自動稽核日誌 {#automatic-audit-logging}

此外掛程式會自動為 INSERT、UPDATE 與 DELETE 操作記錄變更：

### INSERT 時 {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### UPDATE 時 {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### DELETE 時 {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## 運作原理 {#how-it-works}

此外掛程式**沒有查詢攔截器** — 它完全透過 `extendRepository()` 掛鉤運作。建立 Repository 時，外掛程式會包裝其變更方法（`create`、`update`、`delete`、其批次變體，以及在存在時的軟刪除方法），使每次呼叫都能擷取舊值／新值並寫入稽核項目：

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

由於外掛程式是包裝 Repository 方法而非攔截查詢，直接透過執行器或 DAL 執行的變更（`executor.updateTable(...)`、原始 Kysely 查詢）**不會**受到稽核 — 僅有 Repository 方法會受稽核。

## 搭配外掛程式容器使用 {#usage-with-plugin-container}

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

## 特定資料庫專用外掛程式（已棄用） {#database-specific-plugins-deprecated}

:::warning{title="已棄用"}
自 v0.8.7 起，`auditPlugin()` 會自動偵測方言並正確格式化時間戳記。請對所有資料庫統一使用 `auditPlugin()`。`auditPluginPostgreSQL`、`auditPluginMySQL` 與 `auditPluginSQLite` 僅是直接呼叫 `auditPlugin()` 的精簡別名 — 它們本身不包含任何特定於方言的行為。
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

## 資料庫結構 {#database-schema}

:::info{title="自動建立資料表"}
在 `onInit` 期間，外掛程式會檢查 `auditTable`（預設為 `audit_logs`）。現有的資料表會保持不變。若資料表不存在，它會建立一個自動產生的整數主鍵（在 PostgreSQL 上為 `GENERATED BY DEFAULT AS IDENTITY`，在 MySQL 上為 `AUTO_INCREMENT`），以及用於稽核欄位的 `TEXT` 欄位。它不會建立次要索引。

在 MySQL 上，請在**開啟交易之前**於資料庫上初始化外掛程式，或在遷移中建立該資料表。MySQL DDL 會隱式提交尚未完成的寫入。在交易內部進行初始化時，若資料表不存在將會拒絕建立，僅接受已存在的資料表。
:::

針對原生 JSON 欄位或索引，請使用以下其中一個選用的遷移結構。若您的應用程式已有不同的 `audit_logs` 結構，請選擇一個不重複的 `auditTable` 名稱。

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

## 交易支援 {#transaction-support}

稽核日誌具備交易感知能力：

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### 原子性稽核記錄（v0.9） {#atomic-audit-entries-v09}

自 v0.9 起，在**根執行器**（任何交易之外）執行的變更會透過隱式交易重新分派，使變更與其稽核項目能一起提交或復原。若 Repository 無法重新繫結至交易（例如缺少 `withTransaction` 的自訂 Repository 結構），外掛程式會退回盡力而為的循序寫入 — 先提交變更，再寫入稽核項目。在顯式交易內部時，兩次寫入會直接加入該交易，並由呼叫端控制原子性。

## 批次操作最佳化 {#bulk-operation-optimization}

稽核外掛程式會最佳化批次操作：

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

## TypeScript 型別 {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

此套件並未匯出 `AuditRepository` 型別 — 請改為將 `AuditRepositoryExtensions<T>` 介面與您的 Repository 型別組合使用：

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

## 最佳實踐 {#best-practices}

### 1. 將稽核資料表排除於稽核之外 {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. 包含請求上下文 {#2-include-request-context}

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

### 3. 分割大型稽核資料表 {#3-partition-large-audit-tables}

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

### 4. 封存舊的稽核日誌 {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. 為常見查詢建立索引 {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## 效能考量 {#performance-considerations}

### 記憶體管理 {#memory-management}

- 每次操作都會擷取舊值／新值
- 若不需要，請設定 `captureOldValues: false`
- 若不需要，請設定 `captureNewValues: false`

### 查詢最佳化 {#query-optimization}

- 批次操作會使用單一查詢取得舊值
- 稽核項目會以批次方式插入
- 在 `(table_name, entity_id)` 上建立索引至關重要

### 儲存空間成長 {#storage-growth}

- 稽核日誌會隨著每次變更而成長
- 請規劃封存或資料表分割策略
- 請考慮為舊項目設定 TTL 原則

## 與其他外掛程式結合使用 {#combining-with-other-plugins}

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

### 軟刪除涵蓋範圍 {#soft-delete-coverage}

當軟刪除外掛程式與稽核外掛程式一同安裝時，其方法也會受到稽核：

- `softDelete()` 與 `restore()`（以及 `softDeleteMany()` / `restoreMany()`）會記錄為 `UPDATE` 項目 — 它們屬於 `deleted_at` 欄位的狀態轉換
- `hardDelete()` 與 `hardDeleteMany()` 會記錄為 `DELETE` 項目
- 舊值會透過具備 `includeDeleted` 範圍的執行器擷取，因此即使目標資料列已被軟刪除（例如對不可見資料列執行 `restore()` 或 `hardDelete()`），項目依然完整

## 結構驗證（選用） {#schema-validation-optional}

稽核外掛程式提供選用的 Zod 結構定義以供設定驗證使用。這對於 CLI 工具、設定檔解析與執行階段驗證非常有用。

:::info{title="獨立匯出"}
結構定義從 `@kysera/audit/schema` 匯出，以將 Zod 保留為選用相依套件。即使未安裝 Zod，主要的 `@kysera/audit` 匯出仍可正常運作。
:::

### AuditOptionsSchema {#auditoptionsschema}

用於驗證 `AuditOptions` 設定的 Zod 結構定義。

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

### 結構欄位 {#schema-fields}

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

### 型別推斷 {#type-inference}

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

## 延伸閱讀 {#see-also}

- [稽核外掛程式指南](/zh-tw/docs/plugins/audit)
- [@kysera/repository](/zh-tw/docs/api/repository)
- [@kysera/soft-delete](/zh-tw/docs/api/soft-delete)
