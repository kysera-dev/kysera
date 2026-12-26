---
title: "Phân trang"
description: "Các chiến lược và cách triển khai phân trang trong Kysera"
slug: "/vi/docs/guides/pagination"
locale: "vi"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Phân trang {#pagination}

Triển khai phân trang hiệu quả với Kysera.

## Offset gọn nhẹ (`applyOffset`) {#lightweight-offset-applyoffset}

Khi bạn không cần tổng số bản ghi, hãy dùng `applyOffset` để tăng hiệu năng khoảng ~50%:

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**Tính năng chính:**

- Không thực hiện truy vấn COUNT(\*)
- Giới hạn (limit): 1-100 (tự động giới hạn biên; `applyOffset` dùng mức tối đa nội bộ là 100)
- Tương thích với PostgreSQL, MySQL, SQLite và MSSQL

**Kiểm tra giới hạn biên:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Phân trang theo Offset {#offset-pagination}

Phân trang theo số trang truyền thống có kèm tổng số bản ghi.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### Kiểm tra giới hạn biên {#bounds-checking}

Kysera tự động áp dụng các giới hạn an toàn để ngăn ngừa vấn đề hiệu năng:

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**Lưu ý quan trọng:** Số trang lớn khi dùng phân trang theo offset có thể phải bỏ qua rất nhiều dòng và làm suy giảm hiệu năng. Với tập dữ liệu lớn hoặc số trang cao, hãy dùng phân trang theo cursor để thay thế.

### Khi nào nên dùng {#when-to-use}

- Cần hiển thị số trang (ví dụ: "Trang 3 / 10")
- Tập dữ liệu nhỏ đến trung bình
- Cần truy cập ngẫu nhiên tới trang bất kỳ
- Bảng quản trị (admin panel), danh sách đơn giản

### Ưu điểm và nhược điểm {#pros-and-cons}

| Ưu điểm             | Nhược điểm                                  |
| ------------------- | ------------------------------------------- |
| Dễ triển khai       | Độ phức tạp O(n) ở các trang lớn            |
| Có số trang         | Không nhất quán khi dữ liệu thay đổi        |
| Nhảy tới trang bất kỳ | Hiệu năng suy giảm                          |
| Tích hợp kiểm tra biên | Giới hạn tối đa 10.000 dòng mỗi trang     |

## Phân trang theo Cursor {#cursor-pagination}

Phân trang dựa trên keyset hiệu quả cao.

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Kiểm tra giới hạn biên {#bounds-checking-1}

Phân trang theo cursor cũng áp dụng giới hạn biên cho `limit` để đảm bảo an toàn:

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### Khi nào nên dùng {#when-to-use-1}

- Tập dữ liệu lớn
- Giao diện cuộn vô hạn (infinite scroll)
- Dữ liệu thời gian thực (thường xuyên thêm/xóa bản ghi)
- Phản hồi API
- Ứng dụng di động
- Khi bạn cần hiệu năng ổn định ở mọi kích thước tập dữ liệu

### Ưu điểm và nhược điểm {#pros-and-cons-1}

| Ưu điểm                          | Nhược điểm                             |
| -------------------------------- | -------------------------------------- |
| Độ phức tạp O(log n) khi có index | Không có số trang                      |
| Ổn định khi dữ liệu thay đổi     | Chỉ truy cập tuần tự                   |
| Hiệu năng nhất quán              | Triển khai phức tạp hơn                |
| Không giới hạn số trang          | Yêu cầu thứ tự sắp xếp duy nhất        |

## Phân trang trong Repository {#repository-pagination}

Sử dụng các phương thức của repository:

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## Triển khai API {#api-implementation}

### REST API với Offset {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### REST API với Cursor {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## Lọc theo khoảng ngày {#date-range-filtering}

Kết hợp với phân trang để lọc kết quả:

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## Hành vi theo từng cơ sở dữ liệu {#database-specific-behavior}

### Các cơ sở dữ liệu được hỗ trợ {#supported-databases}

Phân trang của Kysera hỗ trợ **PostgreSQL**, **MySQL**, **SQLite** và **MSSQL**. Dialect **không** được tự động nhận diện: `paginate` và `paginateCursor` chỉ đọc tùy chọn `dialect` và mặc định sinh SQL dạng `LIMIT/OFFSET` chuẩn. Trên MSSQL, bạn **bắt buộc** phải truyền `dialect: 'mssql'` để nhận được câu lệnh SQL hợp lệ.

### Yêu cầu và tối ưu cho MSSQL {#mssql-requirements-and-optimizations}

MSSQL có các yêu cầu và tối ưu riêng cho phân trang:

#### Phân trang theo Offset {#offset-pagination-1}

MSSQL **yêu cầu** mệnh đề `ORDER BY` khi sử dụng phân trang theo offset. Kysera sử dụng cú pháp `OFFSET/FETCH NEXT` của MSSQL:

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### Phân trang theo Cursor {#cursor-pagination-1}

Phân trang theo cursor trên MSSQL sử dụng mệnh đề `TOP` để truy vấn hiệu quả:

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

**Tại sao dùng TOP 21 cho limit 20?** Dòng dư ra được lấy thêm để xác định xem có trang tiếp theo hay không (`hasNext`).

### Điều kiện Cursor nhiều cột {#multi-column-cursor-conditions}

Cursor nhiều cột tạo ra các điều kiện `OR` kết hợp — cấu trúc SQL giống nhau trên mọi dialect, bất kể chiều sắp xếp của từng cột:

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

Khi có index nhiều cột khớp với `ORDER BY`, các điều kiện kết hợp này vẫn đạt hiệu năng cao ở mọi độ sâu trang.

### MySQL và SQLite {#mysql-and-sqlite}

MySQL và SQLite sử dụng cú pháp `LIMIT/OFFSET` chuẩn:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Cả hai đều hỗ trợ phân trang theo cursor với các mệnh đề `WHERE` chuẩn:

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### Chỉ định Dialect {#specifying-the-dialect}

Tùy chọn `dialect` là yếu tố kiểm soát việc sinh SQL — `paginate` và `paginateCursor` không bao giờ kiểm tra thực thể Kysely của bạn. Khi bỏ qua, chúng sinh SQL `LIMIT/OFFSET` chuẩn, hoạt động trên PostgreSQL, MySQL và SQLite. MSSQL là trường hợp ngoại lệ: bạn phải truyền tường minh `dialect: 'mssql'`, nếu không SQL sinh ra sẽ lỗi trên máy chủ:

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

Để suy ra dialect tại runtime (ví dụ trong mã nguồn hỗ trợ đa cơ sở dữ liệu), hãy dùng `detectDialect` từ `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Tối ưu hóa cơ sở dữ liệu {#database-optimization}

### Index cho phân trang theo Cursor {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### Partial Index {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Bảo mật Cursor {#cursor-security}

Ngăn chặn giả mạo cursor bằng chữ ký và mã hóa.

### Tại sao bảo mật Cursor lại quan trọng {#why-cursor-security-matters}

Cursor là các giá trị mã hóa base64 mà client có thể giải mã và chỉnh sửa. Nếu không được bảo vệ, người dùng độc hại có thể:

- Giả mạo giá trị cursor để truy cập dữ liệu không được phép
- Nhảy tới các vị trí tùy ý trong tập kết quả
- Vượt qua các giới hạn phân trang
- Truy cập dữ liệu ngoài phạm vi quyền hạn của họ

### Ký HMAC (Khuyến nghị) {#hmac-signing-recommended}

Ký cursor bằng HMAC để phát hiện hành vi giả mạo:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**Cursor bị giả mạo sẽ ném ra lỗi `BadRequestError`:**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### Mã hóa AES-256-GCM (Bảo mật tối đa) {#aes-256-gcm-encryption-maximum-security}

Mã hóa cursor để ẩn hoàn toàn nội dung bên trong:

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**Lợi ích của việc mã hóa:**

- Client không thể giải mã cursor
- Ẩn hoàn toàn trạng thái phân trang
- Ngăn ngừa rò rỉ thông tin
- Vẫn phát hiện giả mạo thông qua chữ ký HMAC

**Cân nhắc về hiệu năng:**

| Phương pháp     | Tốc độ     | Bảo mật | Kích thước Cursor |
| --------------- | ---------- | ------- | ----------------- |
| Không bảo mật   | Nhanh nhất | Không   | Nhỏ nhất          |
| Ký HMAC         | Nhanh      | Cao     | +64 byte          |
| AES-256-GCM     | Tốt        | Tối đa  | +128 byte         |

### Triển khai API có bảo mật {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### Quản lý khóa bí mật {#secret-key-management}

**Thực hành tốt nhất:**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**Tạo khóa bí mật an toàn:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Thêm vào biến môi trường:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Lựa chọn thuật toán {#algorithm-selection}

Chọn thuật toán HMAC dựa trên yêu cầu bảo mật:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Chuyển đổi từ Cursor chưa ký {#migration-from-unsigned-cursors}

Cho hết hạn các cursor cũ tại thời điểm chuyển đổi. Yêu cầu client bắt đầu phân trang lại và giữ khóa bí mật trên máy chủ. Từ chối chữ ký không hợp lệ. Việc thử lại mà không xác minh sẽ âm thầm bỏ qua bước kiểm tra tính toàn vẹn.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## Thực hành tốt nhất {#best-practices}

### 1. Luôn kèm theo cột phân biệt thứ tự (Tie-Breaker) {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Giới hạn kích thước trang tối đa {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Dùng Cursor cho tập dữ liệu lớn {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Lưu cache tổng số bản ghi {#4-cache-total-count}

Giá trị đếm này dùng chung trong phạm vi một tenant. Hãy đưa mọi ràng buộc về quyền hiển thị vào khóa cache, giới hạn dung lượng cache cho các tiến trình chạy dài, và vô hiệu hóa cache khi ghi dữ liệu nếu cần độ mới chính xác.

Với phân trang theo offset, truy vấn đếm tổng số bản ghi có thể rất tốn kém:

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. Cân nhắc phân trang trì hoãn (Deferred Pagination) {#5-consider-deferred-pagination}

Đối với các truy vấn phức tạp, hãy lấy danh sách ID trước:

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
