---
title: "稽核"
description: "Kysera 的稽核記錄外掛"
slug: "/zh-tw/docs/plugins/audit"
locale: "zh-tw"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# 稽核外掛 {#audit-plugin}

透過完整的稽核記錄功能，自動追蹤資料庫的變更。這是一個**repository 層級的外掛**：它透過 `extendRepository()` 包裝 repository 的變更（mutation）方法來運作，並不具備查詢攔截器——只有透過 repository 執行的變更才會被記錄。

## 安裝 {#installation}

```bash
npm install @kysera/audit
```

## 基本用法 {#basic-usage}

### 搭配 Repository 模式 {#with-repository-pattern}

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

### 直接透過 Executor 寫入不會進行稽核 {#direct-executor-writes-are-not-audited}

此外掛沒有 `interceptQuery` 掛鉤——稽核只會發生在 repository 方法的包裝函式中。直接對 executor 發出的寫入操作（或透過 DAL 變更方法）會正常執行，但**不會產生任何稽核記錄**。這是靜默發生的：不會有任何錯誤，該資料列只是單純不會出現在稽核軌跡中。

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
若需要完整的稽核軌跡，請務必將**每一次變更操作**都導向 repository，並將直接的 executor／DAL 用法保留給讀取操作。
:::

## 設定 {#configuration}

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

### 設定範例 {#configuration-examples}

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

## 稽核記錄結構 {#audit-log-structure}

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

## 新增的方法 {#added-methods}

| 方法                                  | 說明                                       | 回傳值                    |
| ------------------------------------- | ------------------------------------------ | ------------------------- |
| `getAuditHistory(entityId, options?)` | 取得特定實體的變更歷史記錄                 | `ParsedAuditLogEntry[]`   |
| `getAuditLogs(entityId, options?)`    | `getAuditHistory` 的別名                   | `ParsedAuditLogEntry[]`   |
| `getAuditLog(auditId)`                | 取得指定的稽核記錄項目（原始資料）         | `AuditLogEntry \| null`   |
| `getTableAuditLogs(filters?)`         | 搭配篩選條件查詢整張資料表的稽核記錄       | `ParsedAuditLogEntry[]`   |
| `getUserChanges(userId, options?)`    | 特定使用者對此 repository 資料表所做的變更 | `ParsedAuditLogEntry[]`   |
| `restoreFromAudit(auditId)`           | 將實體還原至先前的狀態                     | `T`                       |

:::info{title="已解析與原始資料的差異"}
歷史查詢方法會回傳 `ParsedAuditLogEntry[]`。它們同時支援 JSON 文字與資料庫驅動程式解碼後的物件。`restoreFromAudit()` 可針對任一種格式還原帶有標記的日期與大整數（big integers）。`getAuditLog()` 則會回傳原始資料列：預設文字欄位會回傳字串，原生 JSON 欄位則會回傳驅動程式專屬的值。
:::

## 查詢稽核記錄 {#querying-audit-logs}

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

### 跨資料表查詢 {#table-wide-queries}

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

### 使用者活動追蹤 {#user-activity-tracking}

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

### 篩選器型別 {#filter-types}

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

## 從稽核記錄還原 {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

具體的還原行為取決於稽核記錄中記載的操作類型：

| 記錄操作 | 還原行為                                                               |
| -------- | ---------------------------------------------------------------------- |
| `UPDATE` | 透過受稽核的更新操作將實體回復為 `old_values`。即使該資料列在受稽核的變更之後遭到軟刪除（soft-deleted），此操作依然有效——更新會透過帶有 `includeDeleted` 範圍的 executor 重新分派執行。 |
| `DELETE` | 透過受稽核的建立操作從 `old_values` 重新建立實體。                     |
| `INSERT` | 拋出 `AuditRestoreError`——該實體為新建資料，沒有可回復的先前狀態。     |

還原操作會透過受稽核的建立／更新路徑執行，因此也會產生一筆新的稽核記錄，並與其他變更操作一樣具備原子性。

## 資料庫結構描述 {#database-schema}

在 `onInit` 期間，外掛會檢查 `auditTable`（預設為 `audit_logs`）。若資料表已存在，外掛會保持不變；若資料表不存在，則會建立一個自動產生的整數主鍵（PostgreSQL 上為 `GENERATED BY DEFAULT AS IDENTITY`，MySQL 上為 `AUTO_INCREMENT`）以及用於存放稽核欄位的 `TEXT` 欄位，且不會建立任何次要索引（secondary indexes）。

在 MySQL 上，請在**開啟交易之前**於資料庫上初始化此外掛，或在遷移（migration）中建立該資料表。MySQL 的 DDL 會隱含提交（implicitly commit）尚未提交的寫入。在交易內部進行初始化時，外掛會拒絕建立不存在的資料表，但會接受已存在的資料表。

手動建立資料表為可選步驟——當您希望使用資料庫原生型別（例如 PostgreSQL 上的 `JSONB`），或希望由遷移系統管理資料庫結構描述時，可採用此方式：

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

## 交易支援 {#transaction-support}

稽核記錄具備交易感知能力（transaction-aware）：

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### 明確交易之外的原子性 {#atomicity-outside-explicit-transactions}

當變更操作在**根 executor**（未開啟交易）上執行時，外掛會在隱含交易（implicit transaction）中重新分派該操作，並重新套用完整的外掛鏈，確保變更本身與其稽核記錄會**一起**提交或回滾。

- **在明確交易內部**：呼叫端已自行控制原子性——變更與稽核記錄會寫入同一個交易中。
- **無法使用隱含交易時**（例如 repository 無法在交易上重建）：外掛會退回採用盡力而為的循序記錄方式——先執行變更，再寫入稽核記錄。

## 批次操作最佳化 {#bulk-operation-optimization}

:::tip{title="效能最佳化（v0.7.3）"}
稽核外掛針對批次操作進行了顯著的效能最佳化，與傳統逐筆實作相比，大型批次的執行速度提升約 **100 倍**。
:::

稽核外掛會使用批次 INSERT 來為所有稽核記錄最佳化批次操作：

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

### 效能比較 {#performance-comparison}

| 方式            | 100 筆資料          | 查詢次數               |
| --------------- | ------------------- | ---------------------- |
| **舊版（N+1）** | 100 次 INSERT 查詢  | 約 102 次查詢          |
| **新版（批次）** | 1 次批次 INSERT     | 約 3 次查詢            |
| **改善幅度**    | **快約 100 倍**     | **減少約 97% 查詢次數** |

### 最佳化的方法 {#optimized-methods}

稽核外掛會使用批次稽核記錄來包裝基礎 repository 的批次方法：

- `bulkCreate(inputs)` - 以單一批次 INSERT 寫入稽核記錄
- `bulkUpdate(updates)` - 批次擷取舊值、批次 INSERT 稽核記錄
- `bulkDelete(ids)` - 批次刪除前探測（同時擷取舊值）、批次 INSERT 稽核記錄

:::warning{title="createMany / updateMany 不會進行稽核"}
`createMany()` 與 `updateMany()` 是由 **timestamps 外掛**新增的，並直接透過 executor 寫入——它們永遠不會經過稽核包裝函式，因此不會產生任何稽核記錄。若需要受稽核的批次寫入，請使用 `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`。
:::

### 與其他外掛共享資料列讀取（v0.10+） {#shared-row-fetch-with-other-plugins-v010}

`update()`、`delete()` 與 `bulkUpdate()` 的舊值擷取會透過 `@kysera/core` 中的**單次操作資料列快取（per-operation row cache）**執行，並經由原始 db 讀取資料列（略過外掛攔截）。當與 `@kysera/rls` 堆疊使用時，一次受保護的變更操作現在只需發出單一次共享的前置擷取 SELECT——由稽核的舊值擷取與 RLS 的值策略檢查共用同一筆資料列——而不是每個外掛各發出一次 SELECT。此快取僅限於單一次 repository 呼叫的範圍內，絕不會跨呼叫重複使用。

由於稽核記錄只會在變更確實成功時才寫入（成功變更的資料列在變更當下必定符合所有 SQL 層級的限縮條件，包括 RLS 篩選與軟刪除述詞），將該次讀取切換至原始 db 並不會改變最終寫入哪些稽核記錄。在 check-then-act 的競態條件視窗中，擷取到的 `old_values` 現在也會是資料列真實的事前影像，而非被篩選掉時的 `null`。

### 軟刪除操作涵蓋範圍 {#soft-delete-operation-coverage}

當軟刪除（soft-delete）外掛擴充同一個 repository 時（它會優先執行——具備較高優先權），稽核外掛也會包裝它的方法：

| 方法                                     | 稽核記錄類型 |
| ---------------------------------------- | ------------ |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`     |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`     |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`     |

這些項目的舊值會透過帶有 `includeDeleted` 範圍的 executor 擷取，因此被軟刪除篩選隱藏的資料列（還原或永久刪除的目標）仍然可以被讀取以建立稽核記錄——同時所有其他外掛（如 RLS 等）仍維持啟用狀態。對於 `softDelete(id)` 與 `restore(id)`，這次讀取同樣會經過單次操作資料列快取：軟刪除自身 `restore()` 的存在性探測具備相同的可見性，因此會直接重複使用該快取（以一次共享的 SELECT 取代兩次查詢）。

## 特定資料庫外掛 {#database-specific-plugins}

為了獲得最佳相容性，請使用對應的稽核外掛設定：

:::info{title="自動方言偵測"}
自 v0.8.7 起，`auditPlugin()` 會透過 `@kysera/core` 的 `detectDialect()` 自動偵測資料庫方言，並為每種資料庫正確格式化時間戳記。特定方言的變體已經棄用。
:::

| 資料庫     | 外掛                         | 備註                                 |
| ---------- | ---------------------------- | ------------------------------------ |
| 所有資料庫 | `auditPlugin()`              | 自動偵測方言並正確格式化時間戳記     |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **已棄用** — 請改用 `auditPlugin()`  |
| MySQL      | ~~`auditPluginMySQL()`~~      | **已棄用** — 請改用 `auditPlugin()`  |
| SQLite     | ~~`auditPluginSQLite()`~~     | **已棄用** — 請改用 `auditPlugin()`  |

### 建議用法（所有資料庫） {#recommended-usage-all-databases}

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

### 已棄用的特定資料庫變體 {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
目前所有特定資料庫的外掛都使用相同的核心實作搭配適合該資料庫的時間戳記格式。通用的 `auditPlugin()` 也能在所有資料庫上運作。特定資料庫變體僅為了未來的最佳化與明確的型別表達而保留。
:::

## 最佳實踐 {#best-practices}

### 1. 從稽核中排除稽核資料表 {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent']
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
```

### 4. 封存舊的稽核記錄 {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## 延伸閱讀 {#see-also}

- [@kysera/audit API 參考](/zh-tw/docs/api/audit)
- [Timestamps 外掛指南](/zh-tw/docs/plugins/timestamps)
