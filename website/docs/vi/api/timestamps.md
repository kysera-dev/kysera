---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Tham chiếu API cho plugin tự động quản lý dấu thời gian"
slug: "/vi/docs/api/timestamps"
locale: "vi"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin quản lý dấu thời gian tự động cho Kysera - Tự động quản lý các dấu thời gian `created_at` và `updated_at` trên các thực thể của bạn.

## Cài đặt {#installation}

```bash
npm install @kysera/timestamps
```

## Tổng quan {#overview}

| Chỉ số                | Giá trị                                                                           |
| --------------------- | --------------------------------------------------------------------------------- |
| **Kích thước Bundle** | ~4 KB (đã rút gọn)                                                                |
| **Dependencies**      | @kysera/core                                                                      |
| **Peer Dependencies** | @kysera/executor, kysely >=0.29.0, @kysera/repository (tùy chọn), zod (tùy chọn) |

## Thành phần export {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Tạo một instance của plugin timestamps.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Ví dụ cấu hình {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Phương thức Repository {#repository-methods}

Khi một repository được mở rộng bởi plugin timestamps, các phương thức sau sẽ được thêm vào:

### Interface TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Truy vấn theo khoảng thời gian {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Tìm các bản ghi được tạo sau một thời điểm cụ thể.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Tham số:**

- `date` - Đối tượng Date hoặc chuỗi ISO

**Ví dụ:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Tìm các bản ghi được tạo trước một thời điểm cụ thể.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Ví dụ:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Tìm các bản ghi được tạo trong một khoảng thời gian.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Ví dụ:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Tìm các bản ghi được cập nhật sau một thời điểm cụ thể.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Ví dụ:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Bản ghi gần đây {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Lấy các bản ghi được tạo gần đây nhất.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Tham số:**

- `limit` - Số lượng bản ghi tối đa (mặc định: 10)

**Ví dụ:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Lấy các bản ghi được cập nhật gần đây nhất.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Ví dụ:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Thao tác hàng loạt {#batch-operations}

:::info{title="bulkCreate / bulkUpdate cũng được bọc lại"}
Khi repository cơ sở cung cấp `bulkCreate()` và `bulkUpdate()`, plugin cũng sẽ ghi đè chúng — các thao tác ghi hàng loạt nhận được dấu thời gian giống như thao tác trên từng dòng đơn lẻ, không cần gọi thêm phương thức nào.
:::

#### createMany {#createmany}

Tạo nhiều bản ghi với dấu thời gian tự động.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Ví dụ:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Cập nhật nhiều bản ghi với `updated_at` tự động. Sử dụng `primaryKeyColumn` đã cấu hình cho mệnh đề WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Giá trị trả về:** Mảng các bản ghi đã được cập nhật.

**Ví dụ:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Chỉ cập nhật dấu thời gian cho nhiều bản ghi. Sử dụng `primaryKeyColumn` đã cấu hình cho mệnh đề WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Ví dụ:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Tiện ích {#utilities}

#### touch {#touch}

Chỉ cập nhật dấu thời gian `updated_at` cho một bản ghi. Sử dụng `primaryKeyColumn` đã cấu hình cho mệnh đề WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Tham số:**

- `id` - Khóa chính của bản ghi (dạng số)

**Giá trị trả về:** void (cập nhật trực tiếp bản ghi)

**Ví dụ:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Tạo một bản ghi mà bỏ qua việc thiết lập dấu thời gian tự động.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Ví dụ:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Cập nhật một bản ghi mà không làm thay đổi `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Ví dụ:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Lấy tên các cột đã được cấu hình.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Ví dụ:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Thiết lập dấu thời gian tự động {#automatic-timestamp-setting}

### Khi tạo mới {#on-create}

Plugin tự động thiết lập `created_at` khi chèn bản ghi:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Khi cập nhật {#on-update}

Plugin tự động thiết lập `updated_at` khi cập nhật bản ghi:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Cách hoạt động {#how-it-works}

Plugin **không có query interceptor** — nó hoạt động hoàn toàn thông qua hook `extendRepository()`. Khi một repository được tạo, plugin sẽ ghi đè các phương thức ghi của nó để chèn dấu thời gian vào dữ liệu đầu vào trước khi phương thức gốc chạy:

- `create()`, `createMany()`, và `bulkCreate()` thiết lập `created_at` (và `updated_at` khi `setUpdatedAtOnInsert` là true)
- `update()`, `updateMany()`, và `bulkUpdate()` thiết lập `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Vì plugin bọc các phương thức của repository thay vì chặn truy vấn, nên các thao tác ghi thực hiện trực tiếp qua executor hoặc DAL (`executor.insertInto(...)`, truy vấn Kysely thuần) sẽ **không** được gắn dấu thời gian — chỉ các phương thức của repository mới được áp dụng.

## Sử dụng với Plugin Container {#usage-with-plugin-container}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

## Lược đồ cơ sở dữ liệu {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Kiểu TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Kiểu lược đồ cơ sở dữ liệu {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Hiệu năng {#performance}

Plugin timestamps chỉ tạo ra độ trễ bổ sung tối thiểu:

| Thao tác            | Chi phí bổ sung                                                                   |
| ------------------- | --------------------------------------------------------------------------------- |
| create              | +0.1ms                                                                            |
| update              | +0.1ms                                                                            |
| findRecentlyCreated | +0.2ms                                                                            |
| createMany          | Một câu lệnh INSERT hàng loạt trên PostgreSQL/SQLite; fallback từng dòng trên MySQL/MSSQL |

`createMany()` thực thi một câu lệnh `INSERT ... RETURNING` hàng loạt trên PostgreSQL và SQLite. MySQL và MSSQL không hỗ trợ `RETURNING`, vì vậy nó chuyển sang chèn từng dòng và truy vấn lại từng bản ghi theo khóa chính — hai truy vấn cho mỗi bản ghi, nên chi phí tăng tuyến tính theo số lượng.

## Hỗ trợ cột khóa chính {#primary-key-column-support}

Tùy chọn `primaryKeyColumn` được sử dụng bởi tất cả các phương thức dựa trên ID:

| Phương thức       | Tuân thủ `primaryKeyColumn`?     |
| ----------------- | -------------------------------- |
| `create()`        | Không áp dụng                    |
| `update()`        | Không áp dụng                    |
| `touch(id)`       | ✅ Có                            |
| `updateMany(ids)` | ✅ Có                            |
| `touchMany(ids)`  | ✅ Có                            |
| `createMany()`    | ✅ Có (cho cơ chế fallback MySQL) |

## Thực hành tốt nhất {#best-practices}

### 1. Đánh chỉ mục các cột dấu thời gian {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Dùng để theo dõi hoạt động {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Kết hợp với các plugin khác {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Loại trừ các bảng hệ thống {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Xác thực lược đồ (Tùy chọn) {#schema-validation-optional}

Plugin timestamps cung cấp các Zod schema tùy chọn để xác thực cấu hình. Điều này hữu ích cho các công cụ CLI, phân tích tệp cấu hình và xác thực lúc chạy (runtime validation).

:::info{title="Export riêng biệt"}
Các schema được export từ `@kysera/timestamps/schema` để giữ Zod là một dependency tùy chọn. Entrypoint chính `@kysera/timestamps` hoạt động bình thường mà không cần cài đặt Zod.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Zod schema để xác thực cấu hình `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Các trường của Schema {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Suy luận kiểu {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Xem thêm {#see-also}

- [Hướng dẫn Plugin Timestamps](/vi/docs/plugins/timestamps)
- [@kysera/repository](/vi/docs/api/repository)
- [@kysera/soft-delete](/vi/docs/api/soft-delete)
