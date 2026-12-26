---
title: "Dấu thời gian (Timestamps)"
description: "Plugin quản lý dấu thời gian tự động cho Kysera"
slug: "/vi/docs/plugins/timestamps"
locale: "vi"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin Timestamps {#timestamps-plugin}

Tự động quản lý các dấu thời gian `created_at` và `updated_at` trên các thực thể của bạn. Đây là một **plugin cấp repository**: nó hoạt động bằng cách bọc các phương thức ghi của repository thông qua `extendRepository()` và không có trình chặn truy vấn (query interceptor) — các thao tác ghi thực hiện trực tiếp trên executor hoặc thông qua truy vấn DAL sẽ **không** được gắn dấu thời gian.

## Cài đặt {#installation}

```bash
npm install @kysera/timestamps
```

## Cách sử dụng cơ bản {#basic-usage}

### Với Repository Pattern {#with-repository-pattern}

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

### Các thao tác ghi qua Executor và DAL KHÔNG được gắn dấu thời gian {#executor-and-dal-writes-are-not-timestamped}

Plugin này không có hook `interceptQuery` — nó chỉ mở rộng các repository. Một câu lệnh chèn (insert) được thực thi trực tiếp trên executor (hoặc từ một truy vấn DAL) sẽ đi qua nguyên trạng không thay đổi:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Hãy định tuyến các thao tác ghi thông qua repository để tự động nhận dấu thời gian:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Đối với các thao tác ghi qua executor/DAL, hãy tự thiết lập các cột này hoặc dựa vào giá trị mặc định của cơ sở dữ liệu (`DEFAULT CURRENT_TIMESTAMP`).

## Cấu hình {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Hỗ trợ cột khóa chính {#primary-key-column-support}

Tất cả các phương thức sử dụng bộ lọc theo ID đều tuân thủ tùy chọn cấu hình `primaryKeyColumn`:

| Phương thức | Sử dụng `primaryKeyColumn`? | Ghi chú |
| ----------------- | ------------------------ | --------------------------- |
| `create()` | Không áp dụng | Không lọc theo ID |
| `update()` | Không áp dụng | Không lọc theo ID |
| `touch(id)` | ✅ Có | Dùng khóa chính đã cấu hình |
| `updateMany(ids)` | ✅ Có | Dùng khóa chính đã cấu hình |
| `touchMany(ids)` | ✅ Có | Dùng khóa chính đã cấu hình |
| `createMany()` | ✅ Trên MySQL/MSSQL | Cơ chế dự phòng truy vấn lại các hàng vừa chèn theo khóa chính |

:::tip{title="Khóa chính UUID"}
Đối với các bảng sử dụng UUID hoặc khóa chính tùy chỉnh, hãy cấu hình `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Ví dụ cấu hình {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Các phương thức được thêm vào {#added-methods}

Ngoài các phương thức dưới đây, plugin còn tự động bọc một cách trong suốt các phương thức `create()`, `update()`, `bulkCreate()` và `bulkUpdate()` của repository cơ sở (khi có mặt), nhờ đó cả thao tác ghi đơn lẻ và ghi hàng loạt đều nhận được cơ chế chèn dấu thời gian giống nhau — không cần gọi riêng biệt.

### Truy vấn theo khoảng thời gian {#date-range-queries}

| Phương thức | Mô tả |
| -------------------------------- | --------------------------- |
| `findCreatedAfter(date)` | Bản ghi được tạo sau mốc thời gian |
| `findCreatedBefore(date)` | Bản ghi được tạo trước mốc thời gian |
| `findCreatedBetween(start, end)` | Bản ghi được tạo trong khoảng thời gian |
| `findUpdatedAfter(date)` | Bản ghi được cập nhật sau mốc thời gian |

### Bản ghi gần đây {#recent-records}

| Phương thức | Mô tả |
| ----------------------------- | ----------------------------------- |
| `findRecentlyCreated(limit?)` | Được tạo gần đây nhất (mặc định: 10) |
| `findRecentlyUpdated(limit?)` | Được cập nhật gần đây nhất (mặc định: 10) |

### Thao tác hàng loạt {#batch-operations}

| Phương thức | Mô tả | Giá trị trả về |
| ------------------------ | -------------------------------- | ------- |
| `createMany(inputs)` | Tạo mới với dấu thời gian tự động | `T[]` |
| `updateMany(ids, input)` | Cập nhật với dấu thời gian tự động | `T[]` |
| `touchMany(ids)` | Chỉ cập nhật dấu thời gian | `void` |

### Tiện ích {#utilities}

| Phương thức | Mô tả | Giá trị trả về |
| ----------------------------------- | ----------------------- | ----------------------------------- |
| `touch(id)` | Chỉ cập nhật `updated_at` | `void` |
| `createWithoutTimestamps(input)` | Tạo mới bỏ qua plugin | `T` |
| `updateWithoutTimestamp(id, input)` | Cập nhật bỏ qua plugin | `T` |
| `getTimestampColumns()` | Lấy tên các cột | `{ createdAt: string; updatedAt: string }` |

## Ví dụ sử dụng {#usage-examples}

### Bản ghi gần đây {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Truy vấn theo khoảng thời gian {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (Theo dõi hoạt động gần nhất) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Thao tác hàng loạt {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Bỏ qua dấu thời gian {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Tương thích cơ sở dữ liệu {#database-compatibility}

Plugin timestamps xử lý các khác biệt đặc thù của từng cơ sở dữ liệu về cách trả về bản ghi sau các thao tác INSERT:

### Hỗ trợ mệnh đề RETURNING {#returning-clause-support}

| Cơ sở dữ liệu | Hỗ trợ RETURNING | Hành vi |
| ---------- | ----------------- | ---------------------------------------------- |
| PostgreSQL | ✅ Hỗ trợ đầy đủ | Một câu lệnh `INSERT ... RETURNING *` duy nhất |
| SQLite | ✅ 3.35+ | Một câu lệnh `INSERT ... RETURNING *` duy nhất |
| MySQL | ❌ Không hỗ trợ | Cơ chế dự phòng chèn từng hàng rồi truy vấn lại |
| MSSQL | ❌ Không sử dụng | Cơ chế dự phòng chèn từng hàng rồi truy vấn lại (plugin không dùng mệnh đề OUTPUT) |

### Cách cơ chế dự phòng hoạt động {#how-the-fallback-works}

Trên các hệ quản trị không hỗ trợ `RETURNING` (MySQL, MSSQL), `createMany()` chuyển sang phương án dự phòng là chèn **từng hàng một** và truy vấn lại từng hàng vừa chèn theo khóa chính:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Ảnh hưởng đến hiệu năng:**
- MySQL/MSSQL: `createMany()` thực thi 2 truy vấn cho mỗi hàng (chèn + truy vấn lại) — tổng cộng 2N lượt gửi-nhận mạng (round trip) cho N hàng
- PostgreSQL/SQLite: `createMany()` là một câu lệnh INSERT hàng loạt duy nhất kèm `RETURNING`
- Hãy cân nhắc sử dụng giá trị mặc định của cơ sở dữ liệu cho dấu thời gian trong các kịch bản MySQL/MSSQL có thông lượng cao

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

## Hiệu năng {#performance}

Plugin timestamps chỉ tạo thêm chi phí phụ tối thiểu:

| Thao tác | Chi phí phát sinh |
| -------------------------------- | ---------------------------------------------- |
| create | +0.1ms |
| update | +0.1ms |
| findRecentlyCreated | +0.2ms |
| createMany (PostgreSQL/SQLite) | Một câu lệnh INSERT hàng loạt duy nhất kèm RETURNING |
| createMany (MySQL/MSSQL) | 2 truy vấn cho mỗi hàng (chèn + truy vấn lại theo khóa chính) |

## Xác thực lược đồ (Tùy chọn) {#schema-validation-optional}

Cấu hình của plugin có thể được xác thực bằng Zod thông qua subpath `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Gói `@kysera/timestamps` chính hoạt động mà không cần cài đặt Zod. Chỉ import từ `/schema` nếu bạn cần xác thực tại thời điểm chạy (runtime validation).
:::

## Thực hành tốt nhất {#best-practices}

### 1. Đánh chỉ mục các cột dấu thời gian {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Sử dụng để theo dõi hoạt động {#2-use-for-activity-tracking}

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

## Xem thêm {#see-also}

- [Tham chiếu API @kysera/timestamps](/vi/docs/api/timestamps)
- [Hướng dẫn Plugin Audit](/vi/docs/plugins/audit)
