---
title: "Truy vấn dữ liệu"
description: "Hướng dẫn truy vấn dữ liệu với các toán tử, sắp xếp và phân trang"
slug: "/vi/docs/guides/querying"
locale: "vi"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Truy vấn dữ liệu {#querying-data}

Hướng dẫn này trình bày cách truy vấn dữ liệu hiệu quả bằng các toán tử theo phong cách MongoDB, tính năng sắp xếp và phân trang của Kysera Repository.

## Truy vấn cơ bản {#basic-queries}

### So sánh bằng đơn giản {#simple-equality}

Cách truy vấn đơn giản nhất sử dụng phép so sánh bằng trực tiếp:

```typescript
// Find all active users
const activeUsers = await userRepo.find({
  where: { status: 'active' }
})

// Find user by email
const user = await userRepo.findOne({
  where: { email: 'alice@example.com' }
})
```

### Nhiều điều kiện {#multiple-conditions}

Nhiều điều kiện được kết hợp với nhau bằng toán tử AND:

```typescript
// Find active premium users
const premiumUsers = await userRepo.find({
  where: {
    status: 'active',
    tier: 'premium',
    verified: true
  }
})
```

## Sử dụng toán tử {#using-operators}

### Truy vấn so sánh {#comparison-queries}

```typescript
// Users 18 and older
const adults = await userRepo.find({
  where: { age: { $gte: 18 } }
})

// Products under $50
const affordable = await productRepo.find({
  where: { price: { $lt: 50 } }
})

// Orders from the last 30 days
const recentOrders = await orderRepo.find({
  where: {
    createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
  }
})
```

### Truy vấn IN {#in-queries}

```typescript
// Find users with specific roles
const staffMembers = await userRepo.find({
  where: {
    role: { $in: ['admin', 'moderator', 'support'] }
  }
})

// Exclude certain statuses
const visiblePosts = await postRepo.find({
  where: {
    status: { $nin: ['draft', 'archived', 'deleted'] }
  }
})
```

:::info{title="Ngữ nghĩa NULL theo kiểu MongoDB"}
`$ne` và `$nin` tuân theo ngữ nghĩa của MongoDB: các dòng có cột mang giá trị `NULL`
vẫn **khớp** (`$ne: 30` trả về các dòng có `age = 40` *và* các dòng có `age IS NULL`).
Phép toán SQL thuần túy `<>` / `NOT IN` sẽ âm thầm loại bỏ các dòng NULL — Kysera biên dịch
thành `(col <> ? OR col IS NULL)` giúp bạn. Để loại trừ cả các giá trị NULL, hãy thêm `null` vào
danh sách (`$nin: [30, null]`) hoặc kết hợp với `$isNotNull: true`. Tương tự,
`$in: [40, null]` cũng khớp với các dòng NULL.
:::

:::warning{title="Giá trị toán tử không hợp lệ sẽ ném lỗi"}
Một toán tử hợp lệ nhưng có giá trị sai định dạng (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`) sẽ ném `InvalidOperatorValueError` thay vì
âm thầm bỏ qua bộ lọc. Việc âm thầm bỏ qua bộ lọc sẽ trả về toàn bộ
bảng — gây ra rủi ro lộ dữ liệu.
:::

### Tìm kiếm văn bản {#text-search}

```typescript
// Email domain search
const companyUsers = await userRepo.find({
  where: {
    email: { $endsWith: '@company.com' }
  }
})

// Title contains keyword
const searchResults = await postRepo.find({
  where: {
    title: { $contains: 'typescript' }
  }
})

// Case-insensitive search (all dialects)
const nameSearch = await userRepo.find({
  where: {
    name: { $ilike: '%john%' }
  }
})
```

:::info{title="$ilike khả chuyển"}
`$ilike` được biên dịch thành `LOWER(column) LIKE LOWER(pattern)`, hoạt động trên mọi
dialect được hỗ trợ (từ khóa `ILIKE` gốc của PostgreSQL không tồn tại trong
MySQL/SQLite/MSSQL). Nếu bạn cần `ILIKE` gốc của PostgreSQL (ví dụ cho chỉ mục trigram),
hãy chuyển sang dùng DAL hoặc một truy vấn Kysely thuần túy.
:::

:::info{title="Escape mẫu LIKE"}
Các toán tử `$contains`, `$startsWith` và `$endsWith` tự động escape các ký tự LIKE đặc biệt (`%`, `_`, `\`) trong dữ liệu đầu vào của người dùng và thêm mệnh đề `ESCAPE '\'` vào câu SQL được sinh ra. Điều này ngăn chặn việc khớp ký tự đại diện ngoài ý muốn khi đầu vào chứa các ký tự này.

Các toán tử `$like` và `$ilike` truyền nguyên mẫu (pattern) đi mà không thay đổi, do đó bạn tự kiểm soát các ký tự đại diện.
:::

### Kiểm tra NULL {#null-checks}

```typescript
// Users who haven't verified email
const unverified = await userRepo.find({
  where: {
    emailVerifiedAt: { $isNull: true }
  }
})

// Posts with featured image
const featuredPosts = await postRepo.find({
  where: {
    featuredImageUrl: { $isNotNull: true }
  }
})
```

### Truy vấn theo khoảng {#range-queries}

```typescript
// Products in price range
const midRange = await productRepo.find({
  where: {
    price: { $between: [25, 75] }
  }
})

// Events this week
const thisWeekEvents = await eventRepo.find({
  where: {
    startDate: { $between: [startOfWeek, endOfWeek] }
  }
})
```

## Truy vấn phức tạp {#complex-queries}

### Điều kiện OR {#or-conditions}

```typescript
// Find admins or verified users
const privilegedUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { verified: true }
    ]
  }
})
```

### Logic lồng nhau {#nested-logic}

```typescript
// Active users who are either admin OR (verified AND created recently)
const targetUsers = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { verified: true },
          { createdAt: { $gte: lastMonth } }
        ]
      }
    ]
  }
})
```

### Ví dụ thực tế: Tìm kiếm sản phẩm thương mại điện tử {#real-world-example-e-commerce-product-search}

```typescript
interface ProductSearchParams {
  query?: string
  categories?: string[]
  minPrice?: number
  maxPrice?: number
  inStock?: boolean
  sortBy?: 'price' | 'rating' | 'newest'
  sortDir?: 'asc' | 'desc'
  page?: number
  pageSize?: number
}

async function searchProducts(params: ProductSearchParams) {
  const {
    query,
    categories,
    minPrice,
    maxPrice,
    inStock,
    sortBy = 'newest',
    sortDir = 'desc',
    page = 1,
    pageSize = 20
  } = params

  // Build where clause dynamically
  const where: WhereClause<Product> = {
    status: 'published',
    deletedAt: { $isNull: true }
  }

  if (query) {
    where.name = { $contains: query }
  }

  if (categories?.length) {
    where.category = { $in: categories }
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    where.price = {}
    if (minPrice !== undefined) where.price.$gte = minPrice
    if (maxPrice !== undefined) where.price.$lte = maxPrice
  }

  if (inStock) {
    where.stockQuantity = { $gt: 0 }
  }

  // Map sort field
  const orderByMap = {
    price: 'price',
    rating: 'averageRating',
    newest: 'createdAt'
  } as const

  return productRepo.findAndCount({
    where,
    orderBy: orderByMap[sortBy],
    orderDirection: sortDir,
    limit: pageSize,
    offset: (page - 1) * pageSize
  })
}
```

## Sắp xếp {#sorting}

### Một cột {#single-column}

```typescript
// Newest first
const recentPosts = await postRepo.find({
  where: { status: 'published' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})

// Alphabetical
const sortedUsers = await userRepo.find({
  orderBy: 'name',
  orderDirection: 'asc'
})
```

### Nhiều cột {#multiple-columns}

```typescript
// Sort by last name, then first name
const sortedContacts = await contactRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// Sort by priority (desc), then date (asc)
const sortedTasks = await taskRepo.find({
  where: { status: 'pending' },
  sort: [
    { column: 'priority', direction: 'desc' },
    { column: 'dueDate', direction: 'asc' }
  ]
})
```

## Phân trang {#pagination}

### Phân trang dựa trên offset {#offset-based-pagination}

Phù hợp nhất cho: Trang quản trị, quản lý nội dung, tập dữ liệu nhỏ.

```typescript
async function getPaginatedUsers(page: number, pageSize: number = 20) {
  const { items, total } = await userRepo.findAndCount({
    where: { status: 'active' },
    orderBy: 'createdAt',
    orderDirection: 'desc',
    limit: pageSize,
    offset: (page - 1) * pageSize
  })

  return {
    users: items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      hasNext: page * pageSize < total,
      hasPrev: page > 1
    }
  }
}
```

### Phân trang dựa trên cursor {#cursor-based-pagination}

Phù hợp nhất cho: Cuộn vô hạn (infinite scroll), luồng cập nhật thời gian thực, tập dữ liệu lớn.

```typescript
async function getUserFeed(cursor?: { id: number; createdAt: Date }) {
  const result = await userRepo.paginateCursor({
    limit: 20,
    orderBy: 'createdAt',
    orderDirection: 'desc',
    cursor: cursor ? { value: cursor.createdAt, id: cursor.id } : null
  })

  return {
    users: result.items,
    nextCursor: result.nextCursor,
    hasMore: result.hasMore
  }
}

// Usage
const page1 = await getUserFeed()
// User scrolls down...
const page2 = await getUserFeed(page1.nextCursor)
```

## Chọn cột {#column-selection}

Chỉ chọn các cột bạn cần để đạt hiệu năng tốt hơn:

```typescript
// Get only IDs
const userIds = await userRepo.find({
  where: { status: 'active' },
  select: ['id']
})

// Get display info only
const userList = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'name', 'avatarUrl'],
  orderBy: 'name',
  limit: 100
})

// TypeScript knows the return type
// userList: Pick<User, 'id' | 'name' | 'avatarUrl'>[]
```

## Đếm và kiểm tra tồn tại {#counting-and-existence}

### Đếm bản ghi {#count-records}

```typescript
// Total active users
const totalActive = await userRepo.count({
  where: { status: 'active' }
})

// Pending orders
const pendingCount = await orderRepo.count({
  where: {
    status: 'pending',
    createdAt: { $gte: today }
  }
})
```

### Kiểm tra tồn tại {#check-existence}

```typescript
// Check if email is taken
const emailExists = await userRepo.exists({
  where: { email: 'test@example.com' }
})

if (emailExists) {
  throw new Error('Email already registered')
}

// Check if user has any orders
const hasOrders = await orderRepo.exists({
  where: { userId: user.id }
})
```

## Làm việc với transaction {#working-with-transactions}

Các toán tử hoạt động liền mạch bên trong các transaction:

```typescript standalone
import { createSimpleRepository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; status: string; balance: number; last_login_at: Date }
  orders: { id: number; user_id: number; type: string; amount: number }
}

function createBonuses(db: Kysely<Database>, cutoff: Date) {
  const users = createSimpleRepository(db, 'users', row => row)
  const orders = createSimpleRepository(db, 'orders', row => row)
  return users.transaction(async trx => {
    const eligible = await users.withTransaction(trx).find({
      where: {
        status: 'active', balance: { $gte: 100 }, last_login_at: { $gte: cutoff }
      }
    })
    const txOrders = orders.withTransaction(trx)
    for (const user of eligible) {
      await txOrders.create({ user_id: user.id, type: 'bonus', amount: 10 })
    }
  })
}
```

## Mẹo tối ưu hiệu năng {#performance-tips}

### 1. Sử dụng chỉ mục (Index) {#1-use-indexes}

Đảm bảo cơ sở dữ liệu của bạn có chỉ mục trên các cột được dùng trong `where`, `orderBy` và `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Giới hạn kết quả {#2-limit-results}

Luôn sử dụng `limit` khi bạn không cần tất cả bản ghi:

<!-- doc-snippet: skip -->
```typescript
// Good
const recent = await postRepo.find({
  where: { status: 'published' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// Avoid (fetches all records)
const all = await postRepo.find({
  where: { status: 'published' }
})
const recent = all.slice(0, 10)
```

### 3. Chỉ chọn các cột cần thiết {#3-select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good - only fetch what you need
const list = await userRepo.find({
  select: ['id', 'name'],
  limit: 100
})

// Avoid - fetching all columns including large text fields
const list = await userRepo.find({ limit: 100 })
```

### 4. Dùng count() thay vì find().length {#4-use-count-instead-of-findlength}

<!-- doc-snippet: skip -->
```typescript
// Good
const count = await userRepo.count({
  where: { status: 'active' }
})

// Avoid
const users = await userRepo.find({
  where: { status: 'active' }
})
const count = users.length
```

## Xem thêm {#see-also}

- [Tham chiếu toán tử truy vấn](/vi/docs/api/repository/operators) - Tài liệu đầy đủ về các toán tử
- [Hướng dẫn phân trang](/vi/docs/guides/pagination) - Tìm hiểu sâu về các mẫu phân trang
- [API Repository](/vi/docs/api/repository) - Tài liệu đầy đủ về repository
