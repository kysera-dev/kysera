---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Tài liệu tham khảo API plugin xóa mềm"
slug: "/vi/docs/api/soft-delete"
locale: "vi"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin xóa mềm cho Kysera - Đánh dấu bản ghi là đã xóa mà không xóa vĩnh viễn khỏi cơ sở dữ liệu.

## Cài đặt {#installation}

```bash
npm install @kysera/soft-delete
```

## Tổng quan {#overview}

| Chỉ số                         | Giá trị                                            |
| ------------------------------ | -------------------------------------------------- |
| **Kích thước gói (Bundle)**    | ~4 KB (đã thu gọn)                                 |
| **Phụ thuộc**                  | @kysera/core                                       |
| **Phụ thuộc ngang hàng**       | @kysera/executor, kysely >=0.29.0, zod (tùy chọn)  |

## Các thành phần xuất {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Xuất riêng biệt"}
`SoftDeleteOptionsSchema` và `SoftDeleteOptionsSchemaType` **không** được xuất từ gốc gói. Hãy import chúng từ `@kysera/soft-delete/schema` — điều này giúp Zod tiếp tục là một phụ thuộc tùy chọn.
:::

## Kiến trúc {#architecture}

Plugin xóa mềm sử dụng **Lớp thực thi hợp nhất** (**Unified Execution Layer** - `@kysera/executor`) để hoạt động với cả hai mẫu **Repository** và **DAL**:

- **Giao diện Plugin**: Triển khai giao diện `Plugin` chuẩn từ `@kysera/executor`
- **Chặn truy vấn**: Sử dụng hook `interceptQuery()` để lọc các bản ghi đã xóa mềm khỏi truy vấn SELECT và thu hẹp phạm vi hàng của các câu lệnh UPDATE/DELETE
- **Mở rộng Repository**: Sử dụng hook `extendRepository()` để thêm các phương thức xóa mềm vào repository
- **Bỏ qua theo phạm vi**: Sử dụng kênh `withPluginMetadata()` từ executor khi một truy vấn cần nhìn thấy các hàng đã xóa mềm, trong khi vẫn giữ tất cả các plugin khác hoạt động

### Cách hoạt động {#how-it-works}

1. Executor bọc Kysely bằng một Proxy để chặn các lời gọi `.selectFrom()`, `.updateTable()`, và `.deleteFrom()`
2. Khi một truy vấn được xây dựng, phương thức `interceptQuery()` của plugin được gọi
3. Plugin thêm `WHERE deleted_at IS NULL` vào trình dựng truy vấn — lọc kết quả SELECT và thu hẹp phạm vi hàng của UPDATE/DELETE
4. Truy vấn đã lọc được thực thi
5. Cơ chế này tự động hoạt động trong **cả mẫu Repository và DAL**

## softDeletePlugin {#softdeleteplugin}

Tạo một thực thể plugin xóa mềm.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Ví dụ cấu hình {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Mẫu Repository {#repository-pattern}

Khi sử dụng cùng `@kysera/repository`, plugin sẽ mở rộng các repository với các phương thức bổ sung.

### Thiết lập với Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Giao diện SoftDeleteMethods {#softdeletemethods-interface}

Các repository được mở rộng với những phương thức sau:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Xóa mềm một bản ghi bằng cách thiết lập dấu thời gian `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Tham số:**

- `id` - Khóa chính của bản ghi

**Trả về:** Bản ghi đã xóa mềm với `deleted_at` được thiết lập

**Ném lỗi:** `NotFoundError` nếu bản ghi không tồn tại

**Ví dụ:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Khôi phục một bản ghi đã xóa mềm bằng cách xóa dấu thời gian `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Tham số:**

- `id` - Khóa chính của bản ghi

**Trả về:** Bản ghi đã được khôi phục với `deleted_at` đặt thành null

**Ném lỗi:**

- `NotFoundError` nếu bản ghi không tồn tại
- `RecordNotDeletedError` nếu bản ghi tồn tại nhưng chưa bị xóa mềm
- `SoftDeleteError` nếu bản ghi biến mất giữa chừng khi đang khôi phục (tình trạng tranh chấp - race condition)

Cả ba lớp lỗi này đều được xuất từ `@kysera/core`.

**Ví dụ:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Xóa vĩnh viễn một bản ghi khỏi cơ sở dữ liệu (bỏ qua xóa mềm).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Tham số:**

- `id` - Khóa chính của bản ghi

**Ví dụ:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Tìm một bản ghi theo ID bao gồm cả các bản ghi đã xóa mềm.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Tham số:**

- `id` - Khóa chính của bản ghi

**Trả về:** Bản ghi hoặc `null` nếu không tìm thấy

**Ví dụ:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Tìm tất cả các bản ghi bao gồm cả những bản ghi đã xóa mềm.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Trả về:** Mảng chứa tất cả các bản ghi bao gồm cả bản ghi đã xóa mềm

**Ví dụ:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Chỉ tìm các bản ghi đã xóa mềm.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Trả về:** Mảng chỉ chứa các bản ghi đã xóa mềm

**Ví dụ:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Xóa mềm nhiều bản ghi trong một truy vấn duy nhất (thao tác hàng loạt).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Tham số:**

- `ids` - Mảng các khóa chính

**Trả về:** Mảng các bản ghi đã xóa mềm

**Lưu ý:** Nếu một số ID không tìm thấy, một cảnh báo sẽ được ghi lại và kết quả một phần sẽ được trả về. Thao tác này không ném lỗi cho các bản ghi bị thiếu -- bên gọi có thể kiểm tra độ dài mảng trả về để phát hiện các bản ghi bị thiếu.

**Ví dụ:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Khôi phục nhiều bản ghi đã xóa mềm trong một truy vấn duy nhất (thao tác hàng loạt).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Tham số:**

- `ids` - Mảng các khóa chính

**Trả về:** Mảng các bản ghi đã được khôi phục

**Ví dụ:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Xóa vĩnh viễn nhiều bản ghi trong một truy vấn duy nhất (thao tác hàng loạt).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Tham số:**

- `ids` - Mảng các khóa chính

**Ví dụ:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Mẫu DAL {#dal-pattern}

Plugin hoạt động liền mạch với `@kysera/dal` thông qua lớp executor hợp nhất.

### Thiết lập với DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Hỗ trợ giao dịch (DAL) {#transaction-support-dal}

Các plugin được tự động truyền vào các giao dịch (transaction):

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Bỏ qua bộ lọc (DAL) {#bypassing-filters-dal}

Để bao gồm các hàng đã xóa mềm trong truy vấn DAL, hãy tạo một executor theo phạm vi siêu dữ liệu bằng `withPluginMetadata()` — chỉ bộ lọc xóa mềm bị tắt, còn mọi plugin khác (RLS, timestamps, ...) vẫn hoạt động:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Tránh dùng getRawDb() cho mục đích này"}
`getRawDb()` bỏ qua **tất cả** các bộ chặn plugin, không chỉ riêng xóa mềm. Khi có plugin RLS được cài đặt, nó cũng sẽ gỡ bỏ bộ lọc tenant — gây ra rò rỉ dữ liệu liên tenant. Hãy dùng `withPluginMetadata()` để bỏ qua theo phạm vi.
:::

## Mẫu CQRS-lite {#cqrs-lite-pattern}

Kết hợp Repository (ghi) và DAL (đọc) với các plugin dùng chung:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Lọc truy vấn tự động {#automatic-query-filtering}

Plugin tự động lọc bỏ các bản ghi đã xóa mềm khỏi các truy vấn SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Triển khai chặn truy vấn {#query-interception-implementation}

Plugin sử dụng `interceptQuery()` từ giao diện Plugin của `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Cách hoạt động:**

1. `createExecutor` bọc Kysely bằng một Proxy
2. Khi `.selectFrom()`, `.updateTable()`, hoặc `.deleteFrom()` được gọi, hook `interceptQuery()` của plugin được kích hoạt
3. Bộ lọc `WHERE deleted_at IS NULL` được áp dụng vào trình dựng truy vấn — lọc kết quả SELECT và thu hẹp phạm vi hàng của UPDATE/DELETE
4. Truy vấn đã chỉnh sửa được thực thi
5. Tự động hoạt động trong **cả mẫu Repository và DAL**

## Mẫu ghi đè phương thức {#method-override-pattern}

**QUAN TRỌNG**: Bản thân việc xóa mềm sử dụng mẫu **Ghi đè phương thức (Method Override)** — một câu lệnh `DELETE` không bao giờ bị chuyển đổi ngầm:

- ✅ **Truy vấn SELECT** tự động được lọc để loại trừ các bản ghi đã xóa mềm
- ✅ **Câu lệnh UPDATE/DELETE** được thu hẹp với `deleted_at IS NULL` (các hàng đã xóa mềm không thể bị tác động)
- ❌ **Thao tác DELETE** KHÔNG tự động chuyển đổi thành xóa mềm
- ✅ Sử dụng phương thức `softDelete()` một cách tường minh thay cho `delete()`
- ✅ Sử dụng phương thức `hardDelete()` để bỏ qua xóa mềm và thực hiện DELETE thực sự

Thiết kế này là có chủ ý nhằm đảm bảo tính đơn giản và rõ ràng.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Hỗ trợ giao dịch {#transaction-support}

Các thao tác xóa mềm tuân thủ các thuộc tính ACID và hoạt động chính xác với giao dịch.

### Giao dịch trong mẫu Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Giao dịch trong mẫu DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Mẫu xóa mềm theo tầng {#cascade-soft-delete-pattern}

Đối với các thực thể liên quan, hãy tự triển khai xóa mềm theo tầng (cascade):

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Bỏ qua theo phạm vi {#withpluginmetadata---scoped-opt-out}

Các phương thức mở rộng cần truy cập vào các hàng đã xóa mềm (`restore()`, `findAllWithDeleted()`, `findDeleted()`, ...) sẽ tạo một executor theo phạm vi siêu dữ liệu bằng `withPluginMetadata()` từ `@kysera/executor`. Chỉ bộ lọc xóa mềm phản hồi với siêu dữ liệu này; mọi plugin khác vẫn hoạt động:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Tại sao không dùng getRawDb()?"}
Cách thoát `getRawDb()` trước đây bỏ qua **tất cả** plugin — khi kết hợp với RLS, `findAllWithDeleted()` đã làm lộ hàng của các tenant khác. `getRawDb()` vẫn khả dụng cho các xử lý nội bộ thực sự không dùng plugin, nhưng việc bỏ qua theo phạm vi nên sử dụng `withPluginMetadata()`.
:::

## Lược đồ cơ sở dữ liệu {#database-schema}

Đảm bảo các bảng của bạn có cột `deleted_at`:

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

## Kiểu TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Tham số thứ hai là kiểu repository cơ sở của bạn — kết quả sẽ kết hợp các phương thức của nó với `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Kiểu lược đồ cơ sở dữ liệu {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Kiểu Plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Cân nhắc về hiệu năng {#performance-considerations}

### Thao tác hàng loạt {#batch-operations}

Các thao tác hàng loạt sử dụng một truy vấn duy nhất hiệu quả:

| Số bản ghi | Thời gian vòng lặp | Thời gian hàng loạt | Mức tăng tốc |
| ---------- | ------------------ | ------------------- | ------------ |
| 10         | 200ms              | 15ms                | 13x          |
| 100        | 2000ms             | 20ms                | 100x         |
| 1000       | 20000ms            | 50ms                | 400x         |

### Chỉ mục bán phần (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Hiệu năng truy vấn {#query-performance}

Bộ lọc xóa mềm chỉ thêm một lượng chi phí xử lý rất nhỏ:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Thực hành tốt nhất {#best-practices}

### 1. Sử dụng cột deleted_at cho phép null {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Xử lý xóa theo tầng {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Dọn dẹp bản ghi cũ {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Kết hợp với các plugin khác {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Sử dụng các phương thức tường minh {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Xử lý lỗi {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Ví dụ đầy đủ {#complete-examples}

### Ví dụ mẫu Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Ví dụ mẫu DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Ví dụ CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Xem thêm {#see-also}

- [Hướng dẫn Plugin Xóa mềm](/vi/docs/plugins/soft-delete)
- [@kysera/executor](/vi/docs/api/executor) - Lớp thực thi hợp nhất
- [@kysera/repository](/vi/docs/api/repository) - Mẫu Repository
- [@kysera/dal](/vi/docs/api/dal) - Lớp truy cập dữ liệu (DAL)
- [@kysera/audit](/vi/docs/api/audit) - Ghi nhật ký kiểm toán
