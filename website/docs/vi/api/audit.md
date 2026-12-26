---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Tài liệu tham khảo API plugin ghi nhật ký kiểm toán"
slug: "/vi/docs/api/audit"
locale: "vi"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin ghi nhật ký kiểm toán (audit logging) cho Kysera - Tự động theo dõi mọi thay đổi trong cơ sở dữ liệu với khả năng ghi nhật ký kiểm toán toàn diện.

## Cài đặt {#installation}

```bash
npm install @kysera/audit
```

## Tổng quan {#overview}

| Chỉ số                | Giá trị                                                                           |
| --------------------- | --------------------------------------------------------------------------------- |
| **Kích thước gói**    | ~8 KB (đã thu gọn)                                                                |
| **Phụ thuộc**         | @kysera/core                                                                      |
| **Phụ thuộc ngang hàng** | @kysera/executor, kysely >=0.29.0, @kysera/repository (tùy chọn), zod (tùy chọn) |

## Các thành phần xuất {#exports}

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

| Thành phần xuất | Mục đích |
| --- | --- |
| `AuditTimestamp` | Dấu thời gian kiểm toán có thể là `Date` hoặc chuỗi (`string`) |

## auditPlugin {#auditplugin}

Tạo một thực thể plugin ghi nhật ký kiểm toán.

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

### Ví dụ cấu hình {#configuration-examples}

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

## Phương thức của Repository {#repository-methods}

Khi một repository được mở rộng bởi plugin audit, các phương thức sau sẽ được thêm vào:

### Interface AuditRepositoryExtensions {#auditrepositoryextensions-interface}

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

Lấy lịch sử thay đổi cho một thực thể cụ thể.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Tham số:**

- `entityId` - Khóa chính của thực thể
- `options.limit` - Số lượng bản ghi tối đa
- `options.offset` - Số lượng bản ghi cần bỏ qua

**Giá trị trả về:** Mảng các bản ghi nhật ký kiểm toán đã được phân tích cú pháp, sắp xếp từ mới nhất đến cũ nhất. Các trường `old_values`, `new_values` và `metadata` chấp nhận chuỗi JSON hoặc đối tượng đã được driver giải mã.

**Ví dụ:**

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

Bí danh (alias) của `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Lấy một bản ghi nhật ký kiểm toán cụ thể.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Tham số:**

- `auditId` - ID của bản ghi nhật ký kiểm toán

**Giá trị trả về:** Bản ghi nhật ký kiểm toán hoặc `null`

**Ví dụ:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Lấy toàn bộ nhật ký kiểm toán của bảng với các bộ lọc tùy chọn.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Tham số:**

- `filters` - Các bộ lọc tùy chọn cho truy vấn

**Giá trị trả về:** Mảng các bản ghi nhật ký kiểm toán đã phân tích cú pháp khớp với bộ lọc

**Ví dụ:**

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

Lấy tất cả các thay đổi được thực hiện bởi một người dùng cụ thể trên bảng này.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Tham số:**

- `userId` - ID của người dùng cần lấy danh sách thay đổi (chuỗi)
- `options.limit` - Số lượng bản ghi tối đa
- `options.offset` - Số lượng bản ghi cần bỏ qua

**Giá trị trả về:** Mảng các bản ghi nhật ký kiểm toán đã phân tích cú pháp của người dùng đó

**Ví dụ:**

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

Khôi phục một thực thể về trạng thái trước đó từ một bản ghi nhật ký kiểm toán.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Tham số:**

- `auditId` - ID của bản ghi nhật ký kiểm toán dùng để khôi phục

**Giá trị trả về:** Thực thể đã được khôi phục

**Hành vi theo loại thao tác:**

- Bản ghi `UPDATE` — thực thể được cập nhật trở lại `old_values` của bản ghi, hoàn tác thay đổi. Cách này vẫn hoạt động ngay cả khi hàng đã bị xóa mềm sau lần cập nhật được kiểm toán. Quá trình khôi phục chạy thông qua phương thức `update()` có kiểm toán, nên một bản ghi kiểm toán mới cũng sẽ được ghi lại cho thao tác này.
- Bản ghi `DELETE` — thực thể được tạo lại từ `old_values` thông qua phương thức `create()` có kiểm toán, thao tác này sẽ ghi lại một bản ghi INSERT mới.
- Bản ghi `INSERT` — không thể khôi phục (thực thể đã tồn tại); ném ra lỗi `AuditRestoreError`.

**Lỗi có thể ném ra:**

- `NotFoundError` — không tồn tại bản ghi nhật ký kiểm toán nào với ID đã cho
- `AuditMissingValuesError` — bản ghi không có `old_values` (hoặc không thể phân tích cú pháp)
- `AuditRestoreError` — đối với bản ghi INSERT, thiếu khóa chính trong `old_values`, hoặc repository không có phương thức `create`/`update` cần thiết

Cả ba lớp lỗi này đều được xuất từ `@kysera/core`.

**Ví dụ:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Cấu trúc của các bản ghi nhật ký kiểm toán.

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

`operation` được định kiểu là `string` thông thường (không có kiểu `AuditOperation` nào được xuất); plugin ghi các giá trị quy ước là `'INSERT'`, `'UPDATE'` và `'DELETE'`.

## AuditFilters {#auditfilters}

Các bộ lọc dùng để truy vấn nhật ký kiểm toán.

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

Các phương thức truy vấn (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) trả về `ParsedAuditLogEntry[]`, trong đó `old_values`, `new_values` và `metadata` là đối tượng hoặc `null` bất kể driver trả về chuỗi JSON hay đối tượng đã giải mã.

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

**Lưu ý** — `getAuditLog(auditId)` trả về hàng dữ liệu thô. Kiểu `AuditLogEntry` mô tả các cột văn bản mặc định. Các driver có thể trả về đối tượng đối với các cột JSON gốc. Hãy sử dụng các phương thức lấy lịch sử để nhận giá trị đã phân tích cú pháp nhất quán.

### Tuần tự hóa BigInt và Date {#bigint-and-date-serialization}

`old_values` và `new_values` được lưu trữ dưới dạng JSON. Các giá trị mà JSON không thể biểu diễn nguyên bản sẽ được ghi dưới dạng gắn thẻ (tagged form) và được `restoreFromAudit()` khôi phục lại kiểu ban đầu một cách trong suốt:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Khi khôi phục, các ngày đã gắn thẻ sẽ trở lại thành đối tượng `Date` và các bigint đã gắn thẻ sẽ trở lại thành giá trị `bigint` — thay vì bị giảm cấp thành chuỗi (với `Date`) hoặc gây lỗi trong quá trình tuần tự hóa (với `BigInt`).

## Tự động ghi nhật ký kiểm toán {#automatic-audit-logging}

Plugin tự động ghi nhật ký các thay đổi cho các thao tác INSERT, UPDATE và DELETE:

### Khi INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Khi UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Khi DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Cách hoạt động {#how-it-works}

Plugin **không có trình chặn truy vấn (query interceptor)** — nó hoạt động hoàn toàn thông qua hook `extendRepository()`. Khi một repository được tạo, plugin sẽ bọc các phương thức thay đổi dữ liệu của nó (`create`, `update`, `delete`, các biến thể hàng loạt tương ứng và các phương thức xóa mềm khi có mặt) để mỗi lần gọi đều thu thập giá trị cũ/mới và ghi một bản ghi kiểm toán:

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

Vì plugin bọc các phương thức của repository thay vì chặn truy vấn, nên các thay đổi được thực hiện trực tiếp thông qua executor hoặc DAL (`executor.updateTable(...)`, truy vấn Kysely thô) sẽ **không** được ghi nhật ký kiểm toán — chỉ các phương thức của repository mới được ghi nhận.

## Sử dụng với Plugin Container {#usage-with-plugin-container}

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

## Các plugin dành riêng cho từng cơ sở dữ liệu (Đã lỗi thời) {#database-specific-plugins-deprecated}

:::warning{title="Đã lỗi thời"}
Kể từ v0.8.7, `auditPlugin()` tự động phát hiện phương ngữ (dialect) cơ sở dữ liệu và định dạng dấu thời gian chính xác. Hãy sử dụng `auditPlugin()` cho mọi cơ sở dữ liệu. `auditPluginPostgreSQL`, `auditPluginMySQL` và `auditPluginSQLite` chỉ là các bí danh mỏng gọi trực tiếp `auditPlugin()` — chúng không chứa bất kỳ hành vi riêng nào theo phương ngữ.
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

## Lược đồ cơ sở dữ liệu {#database-schema}

:::info{title="Tự động tạo bảng"}
Trong `onInit`, plugin sẽ kiểm tra `auditTable` (mặc định là `audit_logs`). Các bảng đã tồn tại sẽ được giữ nguyên. Nếu bảng chưa tồn tại, plugin sẽ tạo một khóa chính số nguyên tự sinh (`GENERATED BY DEFAULT AS IDENTITY` trên PostgreSQL, `AUTO_INCREMENT` trên MySQL) và các cột `TEXT` cho các trường kiểm toán. Plugin không tạo thêm chỉ mục phụ nào.

Trên MySQL, hãy khởi tạo plugin trên cơ sở dữ liệu **trước khi mở một transaction**, hoặc tạo bảng trong một migration. DDL của MySQL sẽ ngầm định commit các thao tác ghi đang chờ xử lý. Việc khởi tạo bên trong một transaction sẽ từ chối tạo bảng còn thiếu và chỉ chấp nhận bảng đã tồn tại.
:::

Hãy sử dụng một trong các lược đồ migration tùy chọn dưới đây để dùng cột JSON gốc hoặc các chỉ mục. Chọn một tên `auditTable` riêng biệt nếu ứng dụng của bạn đã có một lược đồ `audit_logs` khác.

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

## Hỗ trợ giao dịch (Transaction) {#transaction-support}

Nhật ký kiểm toán có nhận thức về giao dịch (transaction-aware):

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Bản ghi kiểm toán nguyên tử (v0.9) {#atomic-audit-entries-v09}

Kể từ v0.9, các thao tác thay đổi dữ liệu trên **root executor** (bên ngoài bất kỳ transaction nào) sẽ được điều phối lại thông qua một transaction ngầm định, nhờ đó thao tác thay đổi và bản ghi kiểm toán của nó sẽ cùng commit hoặc cùng rollback. Nếu không thể gắn lại repository vào một transaction (ví dụ: các cấu trúc repository tùy chỉnh không có `withTransaction`), plugin sẽ quay về cơ chế ghi tuần tự theo nỗ lực tốt nhất (best-effort) — thao tác thay đổi commit trước và bản ghi kiểm toán được ghi sau. Bên trong một transaction tường minh, cả hai thao tác ghi chỉ đơn giản tham gia vào transaction đó và phía gọi kiểm soát tính nguyên tử.

## Tối ưu hóa thao tác hàng loạt {#bulk-operation-optimization}

Plugin audit tối ưu hóa các thao tác hàng loạt:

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

## Kiểu dữ liệu TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Gói này không xuất kiểu `AuditRepository` — thay vào đó, hãy kết hợp interface `AuditRepositoryExtensions<T>` với kiểu repository của bạn:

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

## Thực hành tốt nhất {#best-practices}

### 1. Loại trừ bảng nhật ký kiểm toán khỏi quá trình kiểm toán {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Đính kèm ngữ cảnh yêu cầu (Request Context) {#2-include-request-context}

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

### 3. Phân vùng các bảng nhật ký kiểm toán lớn {#3-partition-large-audit-tables}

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

### 4. Lưu trữ các bản ghi kiểm toán cũ {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Sử dụng chỉ mục cho các truy vấn phổ biến {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Lưu ý về hiệu năng {#performance-considerations}

### Quản lý bộ nhớ {#memory-management}

- Giá trị cũ/mới được thu thập theo từng thao tác
- Sử dụng `captureOldValues: false` nếu không cần thiết
- Sử dụng `captureNewValues: false` nếu không cần thiết

### Tối ưu hóa truy vấn {#query-optimization}

- Các thao tác hàng loạt sử dụng truy vấn đơn để lấy các giá trị cũ
- Các bản ghi kiểm toán được chèn hàng loạt (bulk-insert)
- Các chỉ mục trên `(table_name, entity_id)` là rất cần thiết

### Mức tăng dung lượng lưu trữ {#storage-growth}

- Nhật ký kiểm toán tăng lên theo mỗi thay đổi
- Lập kế hoạch lưu trữ dài hạn hoặc phân vùng bảng
- Cân nhắc áp dụng chính sách TTL cho các bản ghi cũ

## Kết hợp với các plugin khác {#combining-with-other-plugins}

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

### Phạm vi hỗ trợ xóa mềm (Soft-Delete) {#soft-delete-coverage}

Khi plugin soft-delete được cài đặt cùng với audit, các phương thức của nó cũng được ghi nhận kiểm toán:

- `softDelete()` và `restore()` (cùng với `softDeleteMany()` / `restoreMany()`) được ghi lại dưới dạng các bản ghi `UPDATE` — chúng là các bước chuyển đổi trạng thái trên cột `deleted_at`
- `hardDelete()` và `hardDeleteMany()` được ghi lại dưới dạng các bản ghi `DELETE`
- Các giá trị cũ được lấy thông qua một executor có phạm vi `includeDeleted`, do đó các bản ghi vẫn đầy đủ ngay cả khi hàng mục tiêu đã bị xóa mềm từ trước (ví dụ: thao tác `restore()` hoặc `hardDelete()` đối với một hàng đang bị ẩn)

## Xác thực lược đồ (Tùy chọn) {#schema-validation-optional}

Plugin audit cung cấp các lược đồ Zod tùy chọn để xác thực cấu hình. Điều này hữu ích cho các công cụ CLI, phân tích tệp cấu hình và xác thực lúc chạy (runtime validation).

:::info{title="Xuất riêng biệt"}
Các lược đồ được xuất từ `@kysera/audit/schema` để giữ Zod là một phụ thuộc tùy chọn. Thành phần xuất chính `@kysera/audit` hoạt động bình thường mà không cần cài đặt Zod.
:::

### AuditOptionsSchema {#auditoptionsschema}

Lược đồ Zod để xác thực cấu hình `AuditOptions`.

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

### Các trường của lược đồ {#schema-fields}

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

### Suy luận kiểu dữ liệu {#type-inference}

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

## Xem thêm {#see-also}

- [Hướng dẫn plugin Audit](/vi/docs/plugins/audit)
- [@kysera/repository](/vi/docs/api/repository)
- [@kysera/soft-delete](/vi/docs/api/soft-delete)
