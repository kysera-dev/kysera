---
title: "Xóa mềm"
description: "Plugin xóa mềm cho Kysera"
slug: "/vi/docs/plugins/soft-delete"
locale: "vi"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin xóa mềm {#soft-delete-plugin}

Đánh dấu bản ghi là đã xóa mà không xóa vĩnh viễn chúng khỏi cơ sở dữ liệu. Việc lọc xóa mềm tự động hoạt động với cả hai mẫu **Repository** và **DAL** thông qua lớp `@kysera/executor` thống nhất.

## Cài đặt {#installation}

```bash
npm install @kysera/soft-delete
```

## Bắt đầu nhanh {#quick-start}

### Mẫu Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Mẫu DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Cấu hình {#configuration}

Tất cả các tùy chọn đều không bắt buộc và có giá trị mặc định hợp lý:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Ví dụ cấu hình {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Mở rộng Repository {#repository-extensions}

Plugin bổ sung các phương thức sau vào các repository được tạo bằng `@kysera/repository`:

### Thao tác trên một bản ghi {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Phương thức | Mô tả | Giá trị trả về | Ngoại lệ |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)` | Đặt deleted_at thành thời gian hiện tại (timestamp được tạo ở phía client, định dạng theo dialect — không phải `CURRENT_TIMESTAMP` của SQL) | Bản ghi đã xóa mềm | `NotFoundError` nếu bản ghi không tồn tại |
| `restore(id)` | Đặt deleted_at thành NULL | Bản ghi đã khôi phục | `NotFoundError` nếu không tìm thấy, `RecordNotDeletedError` nếu chưa bị xóa |
| `hardDelete(id)` | Xóa vĩnh viễn bản ghi (DELETE thực sự) | void | Không áp dụng |
| `findWithDeleted(id)` | Tìm theo ID bao gồm cả bản ghi đã xóa mềm | Bản ghi hoặc null | Không áp dụng |

### Thao tác hàng loạt {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Phương thức | Mô tả | Giá trị trả về | Ngoại lệ |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | Xóa mềm nhiều bản ghi | Mảng các bản ghi đã xóa mềm | Cảnh báo nếu có bất kỳ bản ghi nào không được tìm thấy (trả về kết quả một phần) |
| `restoreMany(ids)` | Khôi phục nhiều bản ghi | Mảng các bản ghi đã khôi phục | Không áp dụng |
| `hardDeleteMany(ids)` | Xóa vĩnh viễn nhiều bản ghi | void | Không áp dụng |

### Phương thức truy vấn {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Phương thức | Mô tả | Giá trị trả về |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()` | Chỉ trả về các bản ghi đang hoạt động (tự động lọc) | Mảng các bản ghi chưa bị xóa |
| `findById(id)` | Chỉ trả về nếu chưa bị xóa (tự động lọc) | Bản ghi hoặc null |
| `findAllWithDeleted()` | Trả về tất cả bản ghi bao gồm cả bản ghi đã xóa mềm | Mảng tất cả các bản ghi |
| `findDeleted()` | Chỉ trả về các bản ghi đã xóa mềm | Mảng các bản ghi đã xóa |

## Tự động lọc truy vấn {#automatic-query-filtering}

Các truy vấn SELECT tự động loại trừ các bản ghi đã xóa mềm trong cả mẫu Repository và DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Cách hoạt động {#how-it-works}

Plugin sử dụng cơ chế chặn truy vấn từ `@kysera/executor`:

1. `createORM` hoặc `createExecutor` bọc Kysely bằng một executor nhận biết plugin
2. Executor chặn các lời gọi `.selectFrom()`, `.updateTable()`, và `.deleteFrom()` bằng Proxy
3. Khi một truy vấn được xây dựng, `interceptQuery()` được gọi cho từng plugin
4. Plugin xóa mềm thêm `WHERE deleted_at IS NULL` vào trình xây dựng truy vấn — lọc kết quả SELECT và thu hẹp phạm vi dòng của UPDATE/DELETE
5. Truy vấn đã được lọc được thực thi

**Điều này tự động hoạt động trong cả hai mẫu Repository và DAL.**

Các tham chiếu có bí danh (alias) được xử lý chính xác: đối với `selectFrom('users as u')`, plugin nhận tên gốc `users` (nhờ vậy danh sách cho phép `tables`/`excludeTables` vẫn khớp) và định danh bộ lọc với bí danh (`WHERE u.deleted_at IS NULL`). Dạng cross-join mảng (`selectFrom(['users as u', 'posts'])`) áp dụng bộ lọc một lần cho mỗi mục bảng khớp.

Biểu thức bảng chung (CTE) cũng được xử lý: executor đăng ký các tên chuỗi được truyền vào `with()` / `withRecursive()`, nên tên CTE không bao giờ bị nhầm với một bảng xóa mềm — `selectFrom('active_users')` trên một CTE sẽ không bị gắn bộ lọc. Phần *thân* CTE vẫn được xây dựng thông qua executor và được lọc bình thường.

### Hành vi lọc {#filtering-behavior}

| Loại truy vấn | Có lọc không? | Ghi chú |
| ---------- | --------- | ------------------------------------ |
| SELECT | ✅ Có | Tự động thêm `WHERE deleted_at IS NULL` |
| INSERT | ❌ Không | Các lệnh chèn không bị ảnh hưởng |
| UPDATE | ✅ Có | Thu hẹp với `deleted_at IS NULL` — các dòng đã xóa mềm không thể bị tác động |
| DELETE | ✅ Có | Thu hẹp với `deleted_at IS NULL`; không được chuyển đổi thành xóa mềm — hãy dùng `softDelete()` |

**Quan trọng**: Các câu lệnh DELETE được thu hẹp xuống các dòng đang hoạt động nhưng KHÔNG tự động chuyển đổi thành xóa mềm. Đây là thiết kế có chủ đích để đảm bảo tính đơn giản và tường minh. Hãy sử dụng phương thức `softDelete()` để thực hiện xóa mềm.

## Ví dụ sử dụng {#usage-examples}

### Ví dụ mẫu Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Ví dụ mẫu DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Mẫu kết hợp (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Lược đồ cơ sở dữ liệu {#database-schema}

Đảm bảo các bảng của bạn có cột deleted_at:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Hỗ trợ giao dịch {#transaction-support}

Gắn kết các repository vào giao dịch bằng `withTransaction(trx)` trước khi thực hiện thay đổi. Việc chỉ gọi `orm.createRepository` vẫn gắn repository vào executor bên ngoài.

### Mẫu Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Mẫu DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Xóa mềm theo tầng {#cascade-soft-delete}

Đối với các thực thể liên quan, hãy tự triển khai xóa mềm theo tầng:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Các plugin tự động được truyền vào các giao dịch**, vì vậy việc lọc xóa mềm hoạt động chính xác trong cả hai mẫu.

## Ghi đè cho từng truy vấn {#per-query-override}

Bạn có thể loại trừ một truy vấn khỏi bộ lọc xóa mềm mà không vô hiệu hóa bất kỳ plugin nào khác bằng cách dẫn xuất một executor có phạm vi metadata.

### Sử dụng withPluginMetadata (Khuyên dùng) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Kênh metadata có phạm vi riêng: chỉ các plugin đọc một khóa một cách tường minh mới phản hồi lại khóa đó. Plugin xóa mềm bỏ qua bộ lọc của nó khi `metadata.includeDeleted === true`; các plugin bảo mật như RLS cố ý bỏ qua kênh này, nên việc loại trừ không thể mở rộng khả năng hiển thị dữ liệu giữa các tenant.

### Tại sao không dùng getRawDb? {#why-not-getrawdb}

`getRawDb()` trả về thực thể Kysely thô và bỏ qua **tất cả** các trình chặn plugin — không chỉ xóa mềm. Khi có plugin RLS được cài đặt, điều đó sẽ biến một truy vấn "bao gồm các dòng đã xóa" vô hại thành một lỗ hổng rò rỉ dữ liệu xuyên tenant. Hãy chỉ dành `getRawDb()` cho các xử lý nội bộ thực sự không dùng plugin và sử dụng `withPluginMetadata` cho các lần loại trừ có phạm vi.

## Thực hành tốt nhất {#best-practices}

### 1. Thiết kế lược đồ {#1-schema-design}

Luôn sử dụng các cột `deleted_at` có thể nhận giá trị null:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Chỉ mục cơ sở dữ liệu {#2-database-indexes}

Tạo các chỉ mục từng phần cho các bản ghi đang hoạt động (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Đối với MySQL và SQLite, sử dụng các chỉ mục thông thường:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Dọn dẹp định kỳ {#3-periodic-cleanup}

Xóa cứng các bản ghi đã xóa mềm cũ để tránh phình to bảng:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Thao tác theo tầng {#4-cascade-operations}

Triển khai xóa mềm theo tầng cho các thực thể liên quan:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Ràng buộc duy nhất {#5-unique-constraints}

Để thực thi mỗi email chỉ có một dòng đang hoạt động, hãy xóa bỏ mọi ràng buộc duy nhất vô điều kiện trên `email` như một phần của migration đã được xem xét. `UNIQUE (email, deleted_at)` cho phép nhiều dòng đang hoạt động vì `deleted_at` có thể nhận giá trị null. Trước khi khôi phục một bản ghi đã xóa, hãy xử lý xung đột tiềm ẩn với một dòng đang hoạt động mới hơn.

PostgreSQL và SQLite hỗ trợ chỉ mục duy nhất từng phần.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Đối với MySQL, hãy lập chỉ mục cho một giá trị được tạo chỉ là `NULL` đối với các dòng đã xóa. Đảm bảo khớp độ dài và collation của cột email nguồn. Ví dụ này giả định các dòng đang hoạt động có email khác null.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Xác thực lược đồ (Tùy chọn) {#schema-validation-optional}

Plugin xóa mềm hỗ trợ tùy chọn xác thực lược đồ Zod cho cấu hình:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Gói `@kysera/soft-delete` chính hoạt động mà không cần cài đặt Zod. Chỉ import từ `/schema` nếu bạn cần xác thực lúc chạy.
:::

## Kiến trúc {#architecture}

Plugin xóa mềm sử dụng lớp `@kysera/executor` thống nhất:

### Giao diện Plugin {#plugin-interface}

Plugin triển khai giao diện `Plugin` tiêu chuẩn từ `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Cách hoạt động {#how-it-works-1}

1. **Chặn truy vấn**: Hook `interceptQuery()` thêm `WHERE deleted_at IS NULL` vào các truy vấn SELECT và thu hẹp phạm vi dòng của các câu lệnh UPDATE/DELETE
2. **Mở rộng Repository**: Hook `extendRepository()` bổ sung các phương thức xóa mềm (softDelete, restore, v.v.)
3. **Loại trừ có phạm vi**: Các phương thức mở rộng cần tiếp cận các bản ghi đã xóa mềm (`restore()`, `findDeleted()`, ...) sử dụng kênh `withPluginMetadata` ở nội bộ thay vì bỏ qua tất cả các plugin
4. **Hỗ trợ đa mẫu**: Hoạt động với cả hai mẫu Repository và DAL

Thao tác kiểm tra tồn tại của `restore()` còn đọc thông qua bộ nhớ đệm dòng theo từng thao tác của `@kysera/core` (v0.10+): khi plugin audit bọc cùng lời gọi đó, việc lấy giá trị cũ của nó có khả năng hiển thị giống hệt nhau và phép kiểm tra sẽ tái sử dụng câu lệnh SELECT đó thay vì phát sinh một câu lệnh thứ hai. Hành vi không thay đổi khi plugin chạy độc lập.

Trên PostgreSQL và SQLite, `softDelete()` gộp thao tác đọc lại sau khi cập nhật thành một câu lệnh `UPDATE ... RETURNING` duy nhất (v0.10+); MySQL và MSSQL vẫn giữ đường dẫn hai câu lệnh UPDATE + SELECT. Kết quả và lỗi giống hệt nhau trên tất cả các dialect.

### Mẫu ghi đè phương thức {#method-override-pattern}

**QUAN TRỌNG**: Bản thân việc xóa mềm sử dụng mẫu **Ghi đè phương thức** — một lệnh `DELETE` không bao giờ bị chuyển đổi âm thầm:

| Thao tác | Hành vi |
| --------------------- | --------------------------------------------------- |
| ✅ Truy vấn SELECT | Tự động lọc (`WHERE deleted_at IS NULL`) |
| ✅ Câu lệnh UPDATE | Thu hẹp với `deleted_at IS NULL` — các dòng đã xóa mềm không thể bị tác động |
| ✅ Câu lệnh DELETE | Thu hẹp với `deleted_at IS NULL`; KHÔNG chuyển đổi thành xóa mềm |
| ✅ Phương thức Repository | Được mở rộng với `softDelete()`, `restore()`, v.v. |
| ✅ Xóa cứng | Sử dụng phương thức `hardDelete()` cho lệnh DELETE thực sự |

**Thiết kế này là có chủ đích để đảm bảo tính đơn giản và tường minh.** Người dùng phải gọi tường minh `softDelete()` thay vì `delete()` để thực hiện xóa mềm.

### Đặc điểm hiệu năng {#performance-characteristics}

- **Chi phí phụ trội của SELECT**: Tối thiểu (chỉ thêm một mệnh đề WHERE)
- **Thao tác hàng loạt**: Một truy vấn duy nhất cho nhiều bản ghi
- **Hỗ trợ chỉ mục**: Khuyên dùng chỉ mục từng phần (PostgreSQL)
- **Hỗ trợ giao dịch**: Tuân thủ đầy đủ ACID
## Xem thêm {#see-also}

- [Tổng quan về Plugin](/vi/docs/plugins/overview)
- [Hướng dẫn viết Plugin](/vi/docs/plugins/authoring-guide)
- [Tham chiếu API @kysera/soft-delete](/vi/docs/api/soft-delete)
- [Tham chiếu API @kysera/executor](/vi/docs/api/executor)
- [Tham chiếu API @kysera/dal](/vi/docs/api/dal)
