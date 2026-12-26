---
title: "Phân trang"
description: "Tài liệu tham khảo API cho các tiện ích phân trang"
slug: "/vi/docs/api/core/pagination"
locale: "vi"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Phân trang {#pagination}

Các tiện ích phân trang dựa trên offset và dựa trên cursor.

## paginate {#paginate}

Phân trang dựa trên offset cho các truy vấn.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Chiến lược đếm {#count-strategies}

Trên các bảng lớn, câu lệnh `COUNT(*)` đằng sau `total` có thể tốn kém hơn cả chính truy vấn lấy trang. Tùy chọn `count` chọn chiến lược thực thi:

| Chế độ | Hành vi |
| --- | --- |
| `'exact'` (mặc định) | Chạy `COUNT(*)`. Giữ nguyên hành vi truyền thống. |
| `'none'` | Bỏ qua hoàn toàn việc đếm. `total`/`totalPages` bị lược bỏ; `hasNext` được suy ra bằng cách lấy `limit + 1` hàng. |
| `'estimated'` | Chỉ dành cho PostgreSQL: đọc thống kê của bộ lập kế hoạch (`pg_class.reltuples`) cho bảng gốc của truy vấn thay vì đếm trực tiếp. Tự động quay về `'exact'` trên các dialect khác, với mệnh đề FROM không phải một bảng đơn, với bảng chưa từng được analyze (`reltuples = -1`), hoặc nếu truy vấn ước tính thất bại. `hasNext` vẫn được xác định bằng cách thăm dò `limit + 1` hàng. |

Khi truyền `count`, chiến lược thực tế tạo ra kết quả sẽ được báo cáo qua
`pagination.countMode` (nếu yêu cầu `'estimated'` bị fallback thì sẽ báo cáo `'exact'`).

:::caution{title="Số lượng ước tính là thống kê toàn bảng"}
`'estimated'` phản ánh số hàng của bảng gốc theo lần cập nhật gần nhất của
ANALYZE/autovacuum — nó bỏ qua các mệnh đề `WHERE`/`JOIN` của bạn và có thể bị cũ.
Chỉ dùng cho gợi ý trên giao diện (ví dụ: "~12,400 kết quả"), tuyệt đối không dùng cho logic
đòi hỏi độ chính xác. Lưu ý thống kê này tính trên toàn bảng, nên khi bật bảo mật cấp hàng (row-level security),
ước tính sẽ không được giới hạn theo các hàng mà người gọi được phép thấy.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Ví dụ {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Phân trang dựa trên cursor giúp xử lý hiệu quả các tập dữ liệu lớn.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Bảo mật Cursor"}
Tùy chọn `security` bật ký HMAC và/hoặc mã hóa AES-256-GCM cho cursor nhằm chống giả mạo. Xem [phần Bảo mật Cursor trong @kysera/core](/vi/docs/api/core#cursor-security) để biết chi tiết.
:::

### Ví dụ {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Kết quả {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Định dạng Cursor {#cursor-format}

Cursor được mã hóa bằng base64:

- **Một cột:** `base64(column):base64(value)`
- **Nhiều cột:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## So sánh hiệu năng {#performance-comparison}

| Phương pháp | Độ phức tạp thời gian | Trường hợp sử dụng                   |
| ----------- | --------------------- | ------------------------------------ |
| Offset      | O(n) ở các trang sâu  | Tập dữ liệu nhỏ, cần số trang        |
| Cursor      | O(log n) với chỉ mục  | Tập dữ liệu lớn, cuộn vô hạn         |

### Khi nào nên dùng Offset {#when-to-use-offset}

- Cần hiển thị số trang (ví dụ: "Trang 3 trên 10")
- Tập dữ liệu nhỏ đến trung bình (< 10,000 hàng)
- Cần truy cập ngẫu nhiên tới bất kỳ trang nào

### Khi nào nên dùng Cursor {#when-to-use-cursor}

- Tập dữ liệu lớn (> 10,000 hàng)
- Giao diện cuộn vô hạn (infinite scroll)
- Dữ liệu thời gian thực (có thêm/xóa trong khi đang phân trang)
- Chỉ cần truy cập tuần tự

## Tối ưu hóa cơ sở dữ liệu {#database-optimizations}

### Điều kiện Cursor nhiều cột {#multi-column-cursor-conditions}

Cursor nhiều cột tạo ra các điều kiện so sánh kết hợp — cùng một cấu trúc trên mọi dialect:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Mỗi cột ORDER BY thêm một nhánh OR: so sánh chặt trên cột hiện tại và so sánh bằng trên tất cả các cột đứng trước. Một chỉ mục tổng hợp tương ứng (bên dưới) giúp các thao tác tra cứu này chạy nhanh.

### Đánh chỉ mục {#indexing}

Tạo các chỉ mục tổng hợp cho phân trang theo cursor:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Phân trang theo cursor đơn giản hóa sử dụng cột `id` theo thứ tự tăng dần. Đây là hàm bao tiện lợi cho `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Bên trong hàm sẽ gọi `paginateCursor` với `orderBy: [{ column: 'id', direction: 'asc' }]`. Bảng bắt buộc phải có cột `id`.

## Thực hành tốt nhất {#best-practices}

### 1. Luôn bao gồm cột phân định (Tie-Breaker) {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Tạo các chỉ mục phù hợp {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Giới hạn kích thước trang tối đa {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Hành vi theo từng cơ sở dữ liệu {#database-specific-behavior}

### Các cơ sở dữ liệu được hỗ trợ {#supported-databases}

Tính năng phân trang của Kysera hỗ trợ PostgreSQL, MySQL, SQLite và MSSQL. Dialect thường được tự động phát hiện nhưng có thể chỉ định tường minh.

### Yêu cầu riêng của MSSQL {#mssql-specific-requirements}

MSSQL có các yêu cầu riêng đối với phân trang theo offset:

#### Phân trang theo Offset {#offset-pagination}

MSSQL yêu cầu phải có mệnh đề `ORDER BY` khi sử dụng phân trang theo offset. Kysera sử dụng cú pháp `OFFSET/FETCH NEXT`:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Quan trọng:** Nếu bạn thực hiện phân trang theo offset trên MSSQL mà không có mệnh đề `ORDER BY`, truy vấn sẽ thất bại.

#### Phân trang theo Cursor {#cursor-pagination}

Phân trang theo cursor trên MSSQL sử dụng mệnh đề `TOP` để tối ưu truy vấn:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL sử dụng cú pháp `LIMIT` tiêu chuẩn; cursor nhiều cột tạo ra các điều kiện kết hợp tương tự như trên các dialect khác:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(Hàng dư — `LIMIT 21` cho `limit: 20` — được lấy để tính `hasNext`, sau đó bị loại bỏ.)

### MySQL và SQLite {#mysql-and-sqlite}

MySQL và SQLite sử dụng cú pháp `LIMIT/OFFSET` tiêu chuẩn:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Tự động phát hiện so với chỉ định Dialect tường minh {#auto-detection-vs-explicit-dialect}

Tham số dialect là tùy chọn. Kysera thường tự động phát hiện loại cơ sở dữ liệu từ thực thể Kysely, nhưng bạn có thể ghi đè giá trị đó:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
