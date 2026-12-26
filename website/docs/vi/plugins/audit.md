---
title: "Nhật ký kiểm toán (Audit)"
description: "Plugin ghi nhật ký kiểm toán (audit log) cho Kysera"
slug: "/vi/docs/plugins/audit"
locale: "vi"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin Audit {#audit-plugin}

Tự động theo dõi các thay đổi trong cơ sở dữ liệu với khả năng ghi nhật ký kiểm toán (audit logging) toàn diện. Đây là một **plugin cấp repository**: nó hoạt động bằng cách bọc các phương thức thay đổi dữ liệu (mutation) của repository thông qua `extendRepository()` và không có trình chặn truy vấn (query interceptor) — chỉ những thay đổi được thực hiện qua repository mới được ghi audit log.

## Cài đặt {#installation}

```bash
npm install @kysera/audit
```

## Cách sử dụng cơ bản {#basic-usage}

### Với Repository Pattern {#with-repository-pattern}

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

### Các thao tác ghi trực tiếp trên Executor KHÔNG được ghi audit {#direct-executor-writes-are-not-audited}

Plugin không có hook `interceptQuery` — việc ghi audit chỉ diễn ra trong các lớp bọc (wrapper) phương thức của repository. Một thao tác ghi được gọi trực tiếp trên executor (hoặc từ một mutation của DAL) vẫn thực thi bình thường nhưng sẽ **không tạo bản ghi audit log nào**. Điều này diễn ra âm thầm: không có lỗi nào xảy ra, hàng dữ liệu đó đơn giản là không bao giờ xuất hiện trong chuỗi nhật ký audit.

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
Nếu một chuỗi nhật ký audit đầy đủ là yêu cầu quan trọng, hãy định tuyến **mọi mutation** đi qua repository và chỉ sử dụng executor/DAL trực tiếp cho các thao tác đọc.
:::

## Cấu hình {#configuration}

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

### Ví dụ cấu hình {#configuration-examples}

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

## Cấu trúc Audit Log {#audit-log-structure}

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

## Các phương thức được thêm vào {#added-methods}

| Phương thức                           | Mô tả                                                        | Kiểu trả về              |
| ------------------------------------- | ------------------------------------------------------------ | ------------------------ |
| `getAuditHistory(entityId, options?)` | Lấy lịch sử thay đổi cho một thực thể                        | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Bí danh (alias) cho `getAuditHistory`                        | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Lấy một bản ghi audit log cụ thể (dạng thô)                  | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Truy vấn audit log trên toàn bảng với bộ lọc                 | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Các thay đổi do một người dùng thực hiện trên bảng của repository này | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Khôi phục thực thể về trạng thái trước đó                    | `T`                      |

:::info{title="Dữ liệu đã phân tích cú pháp so với dữ liệu thô"}
Các phương thức lấy lịch sử trả về `ParsedAuditLogEntry[]`. Chúng chấp nhận cả văn bản JSON lẫn các đối tượng được giải mã bởi driver cơ sở dữ liệu. `restoreFromAudit()` khôi phục lại các giá trị ngày tháng được gắn thẻ và số nguyên lớn ở cả hai định dạng. `getAuditLog()` trả về hàng dữ liệu thô, với chuỗi cho các cột văn bản mặc định hoặc giá trị đặc thù theo driver cho các cột JSON gốc.
:::

## Truy vấn Audit Log {#querying-audit-logs}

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

### Truy vấn trên toàn bảng {#table-wide-queries}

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

### Theo dõi hoạt động người dùng {#user-activity-tracking}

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

### Các kiểu bộ lọc {#filter-types}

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

## Khôi phục từ Audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Hành vi cụ thể phụ thuộc vào thao tác được ghi trong bản ghi audit:

| Thao tác của bản ghi | Hành vi khôi phục                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UPDATE`             | Đưa thực thể trở về `old_values` thông qua một lệnh cập nhật có ghi audit. Hoạt động ngay cả khi hàng đã bị xóa mềm (soft-delete) sau thay đổi được ghi audit — lệnh cập nhật được điều phối lại qua một executor có phạm vi `includeDeleted`. |
| `DELETE`             | Tạo lại thực thể từ `old_values` thông qua một lệnh tạo mới có ghi audit.                                                                                                               |
| `INSERT`             | Ném ra `AuditRestoreError` — thực thể đã tồn tại; không có trạng thái trước đó để khôi phục.                                                                                            |

Quá trình khôi phục chạy qua luồng tạo/cập nhật có ghi audit, vì vậy nó tạo ra một bản ghi audit mới và có tính nguyên tử (atomic) giống như bất kỳ mutation nào khác.

## Lược đồ cơ sở dữ liệu {#database-schema}

Trong quá trình `onInit`, plugin sẽ kiểm tra `auditTable` (mặc định là `audit_logs`). Nó giữ nguyên các bảng đã tồn tại. Đối với bảng chưa tồn tại, nó tạo một khóa chính số nguyên tự sinh (`GENERATED BY DEFAULT AS IDENTITY` trên PostgreSQL, `AUTO_INCREMENT` trên MySQL) và các cột `TEXT` cho những trường audit. Nó không tạo các chỉ mục phụ (secondary index).

Trên MySQL, hãy khởi tạo plugin trên cơ sở dữ liệu **trước khi mở transaction**, hoặc tạo bảng trong một migration. DDL của MySQL sẽ tự động commit ngầm các thao tác ghi đang chờ. Việc khởi tạo bên trong một transaction sẽ từ chối tạo bảng còn thiếu và chỉ chấp nhận bảng đã tồn tại.

Việc tạo bảng thủ công là tùy chọn — hãy làm điều này khi bạn muốn dùng các kiểu dữ liệu gốc của cơ sở dữ liệu (ví dụ `JSONB` trên PostgreSQL) hoặc khi hệ thống migration của bạn cần quản lý lược đồ:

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

## Hỗ trợ Transaction {#transaction-support}

Audit log có nhận biết transaction:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Tính nguyên tử bên ngoài Transaction tường minh {#atomicity-outside-explicit-transactions}

Khi một mutation chạy trên **root executor** (không có transaction nào đang mở), plugin sẽ điều phối lại nó bên trong một transaction ngầm với toàn bộ chuỗi plugin được áp dụng lại, nhờ đó mutation và bản ghi audit của nó được commit hoặc rollback **cùng nhau**.

- **Bên trong một transaction tường minh**: bên gọi đã kiểm soát tính nguyên tử — mutation và bản ghi audit được ghi trên cùng một transaction.
- **Transaction ngầm không khả dụng** (ví dụ: không thể dựng lại repository trên một transaction): plugin sẽ quay về chế độ ghi tuần tự theo khả năng tốt nhất (best-effort) — thực hiện mutation trước, ghi bản ghi audit sau.

## Tối ưu hóa thao tác hàng loạt {#bulk-operation-optimization}

:::tip{title="Tối ưu hiệu năng (v0.7.3)"}
Plugin audit tích hợp các tối ưu hóa hiệu năng đáng kể cho các thao tác theo lô (batch), đạt tốc độ thực thi **nhanh hơn ~100 lần** đối với các lô lớn so với cách triển khai thông thường.
:::

Plugin audit tối ưu hóa các thao tác hàng loạt bằng cách sử dụng batch INSERT cho toàn bộ các bản ghi audit:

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

### So sánh hiệu năng {#performance-comparison}

| Cách tiếp cận    | 100 bản ghi          | Số lượng truy vấn      |
| ---------------- | -------------------- | ---------------------- |
| **Cũ (N+1)**     | 100 truy vấn INSERT  | ~102 truy vấn          |
| **Mới (batch)**  | 1 batch INSERT       | ~3 truy vấn            |
| **Cải thiện**    | **Nhanh hơn ~100x**  | **Ít hơn ~97% truy vấn** |

### Các phương thức được tối ưu {#optimized-methods}

Plugin audit bọc các phương thức hàng loạt của repository cơ sở với khả năng ghi batch audit log:

- `bulkCreate(inputs)` - Một batch INSERT duy nhất cho các bản ghi audit
- `bulkUpdate(updates)` - Truy xuất hàng loạt giá trị cũ, batch audit INSERT
- `bulkDelete(ids)` - Thăm dò hàng loạt trước khi xóa (đồng thời thu thập giá trị cũ), batch audit INSERT

:::warning{title="createMany / updateMany KHÔNG được ghi audit"}
`createMany()` và `updateMany()` được thêm bởi **timestamps plugin** và ghi trực tiếp qua executor — chúng không bao giờ đi qua các lớp bọc của audit, nên không tạo ra bản ghi audit nào. Để ghi hàng loạt có audit, hãy sử dụng `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Dùng chung truy xuất hàng với các Plugin khác (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Thao tác lấy giá trị cũ cho `update()`, `delete()` và `bulkUpdate()` chạy
thông qua **bộ nhớ đệm hàng theo từng thao tác** (per-operation row cache) trong `@kysera/core` và đọc hàng
thông qua db thô (bỏ qua cơ chế chặn của plugin). Khi xếp chồng cùng `@kysera/rls`,
một mutation được bảo vệ giờ đây chỉ phát ra một SELECT lấy trước dùng chung duy nhất — bước thu thập
giá trị cũ của audit và bước kiểm tra chính sách giá trị của RLS dùng lại cùng một hàng — thay vì
mỗi plugin một SELECT. Bộ nhớ đệm chỉ có phạm vi trong đúng một lần gọi repository
và không bao giờ được tái sử dụng giữa các lần gọi.

Vì bản ghi audit chỉ được ghi khi mutation thực sự thành công
(một hàng thành công đã khớp với mọi điều kiện thu hẹp ở cấp SQL — bộ lọc RLS,
vị từ soft-delete — tại thời điểm mutation), việc chuyển thao tác truy xuất sang db thô
không làm thay đổi những bản ghi nào được ghi. Trong các khoảng tranh chấp kiểm tra-rồi-thực-thi (check-then-act),
`old_values` được thu thập giờ đây là ảnh chụp trước thực sự của hàng thay vì
`null`-khi-bị-lọc.

### Phạm vi bao phủ cho thao tác Soft-Delete {#soft-delete-operation-coverage}

Khi plugin soft-delete mở rộng cùng một repository (nó chạy trước — độ ưu tiên cao hơn), plugin audit cũng bọc các phương thức của nó:

| Phương thức                              | Được ghi audit dưới dạng |
| ---------------------------------------- | ------------------------ |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`                 |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`                 |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`                 |

Các giá trị cũ cho những bản ghi này được thu thập thông qua một executor có phạm vi `includeDeleted`, nhờ đó các hàng bị ẩn bởi bộ lọc soft-delete (mục tiêu của lệnh khôi phục hoặc xóa cứng) vẫn có thể được đọc để ghi vào bản ghi audit — mọi plugin khác (RLS, ...) vẫn tiếp tục hoạt động. Đối với `softDelete(id)` và `restore(id)`, lượt truy xuất này cũng đi qua bộ nhớ đệm hàng theo từng thao tác: lượt thăm dò tồn tại của chính `restore()` trong soft-delete có phạm vi hiển thị giống hệt và tái sử dụng lại nó (một SELECT dùng chung thay vì hai).

## Plugin dành riêng cho từng cơ sở dữ liệu {#database-specific-plugins}

Để đạt độ tương thích tối ưu, hãy sử dụng plugin audit phù hợp:

:::info{title="Tự động nhận diện dialect"}
Kể từ v0.8.7, `auditPlugin()` tự động nhận diện dialect cơ sở dữ liệu thông qua `detectDialect()` từ `@kysera/core` và định dạng dấu thời gian phù hợp cho từng cơ sở dữ liệu. Các biến thể riêng theo từng dialect đã bị ngừng khuyến khích sử dụng (deprecated).
:::

| Cơ sở dữ liệu | Plugin                         | Ghi chú                                                       |
| ------------- | ------------------------------ | ------------------------------------------------------------- |
| Tất cả        | `auditPlugin()`                | Tự động nhận diện dialect, định dạng dấu thời gian chính xác  |
| PostgreSQL    | ~~`auditPluginPostgreSQL()`~~ | **Đã ngừng khuyến khích** — hãy dùng `auditPlugin()`          |
| MySQL         | ~~`auditPluginMySQL()`~~      | **Đã ngừng khuyến khích** — hãy dùng `auditPlugin()`          |
| SQLite        | ~~`auditPluginSQLite()`~~     | **Đã ngừng khuyến khích** — hãy dùng `auditPlugin()`          |

### Cách dùng được khuyến nghị (Mọi cơ sở dữ liệu) {#recommended-usage-all-databases}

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

### Các biến thể theo cơ sở dữ liệu đã ngừng khuyến khích {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Tất cả các plugin dành riêng cho từng cơ sở dữ liệu hiện đều sử dụng cùng một phần triển khai cốt lõi với định dạng dấu thời gian phù hợp cho từng cơ sở dữ liệu. Hàm `auditPlugin()` dùng chung cũng hoạt động trên mọi cơ sở dữ liệu. Các biến thể theo từng cơ sở dữ liệu được giữ lại nhằm phục vụ tối ưu hóa trong tương lai và sự rõ ràng về mặt kiểu dữ liệu.
:::

## Các thực hành tốt nhất {#best-practices}

### 1. Loại trừ bảng Audit khỏi việc ghi Audit {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Đính kèm ngữ cảnh Request {#2-include-request-context}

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

### 3. Phân vùng các bảng Audit lớn {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Lưu trữ các Audit Log cũ {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Xem thêm {#see-also}

- [Tài liệu tham khảo API @kysera/audit](/vi/docs/api/audit)
- [Hướng dẫn Plugin Timestamps](/vi/docs/plugins/timestamps)
