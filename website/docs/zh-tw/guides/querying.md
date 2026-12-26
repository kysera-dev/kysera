---
title: "查詢資料"
description: "使用運算子、排序與分頁進行資料查詢的指南"
slug: "/zh-tw/docs/guides/querying"
locale: "zh-tw"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# 查詢資料 {#querying-data}

本指南涵蓋如何使用 Kysera Repository 類似 MongoDB 風格的運算子、排序以及分頁功能來有效率地查詢資料。

## 基本查詢 {#basic-queries}

### 簡單相等條件 {#simple-equality}

最簡單的查詢形式是直接使用相等條件：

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

### 多重條件 {#multiple-conditions}

多重條件會使用 AND 進行組合：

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

## 使用運算子 {#using-operators}

### 比較查詢 {#comparison-queries}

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

### IN 查詢 {#in-queries}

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

:::info{title="MongoDB 的 NULL 語意"}
`$ne` 與 `$nin` 遵循 MongoDB 語意：欄位值為 `NULL` 的資料列**會符合條件**（`$ne: 30` 會回傳 `age = 40` 的資料列*以及* `age IS NULL` 的資料列）。純 SQL 的 `<>` / `NOT IN` 會自動排除 NULL 資料列——Kysera 會為您編譯成 `(col <> ? OR col IS NULL)`。若同時想排除 NULL，請將 `null` 加入清單中（`$nin: [30, null]`）或搭配 `$isNotNull: true` 使用。相對地，`$in: [40, null]` 也會匹配 NULL 資料列。
:::

:::warning{title="格式錯誤的運算子值會拋出例外"}
合法的運算子若搭配格式錯誤的值（`$between: [30]`、`$isNull: 'yes'`、`$contains: null`、`$in: 'oops'`）將會拋出 `InvalidOperatorValueError`，而不是自動忽略該過濾條件。自動忽略過濾條件會回傳整張資料表——這將造成資料外洩風險。
:::

### 文字搜尋 {#text-search}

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

:::info{title="可攜式的 $ilike"}
`$ilike` 會編譯為 `LOWER(column) LIKE LOWER(pattern)`，適用於所有受支援的資料庫方言（PostgreSQL 原生的 `ILIKE` 關鍵字在 MySQL/SQLite/MSSQL 中並不存在）。如果您需要 PostgreSQL 原生的 `ILIKE`（例如搭配 trigram 索引），請改用 DAL 或原生的 Kysely 查詢。
:::

:::info{title="LIKE 模式跳脫"}
`$contains`、`$startsWith` 與 `$endsWith` 運算子會自動跳脫使用者輸入中的特殊 LIKE 字元（`%`、`\`、`_`），並在產生的 SQL 中加入 `ESCAPE '\'` 子句。這能防止當使用者輸入包含這些字元時發生非預期的萬用字元匹配。

`$like` 與 `$ilike` 運算子則會依原樣傳遞模式字串，讓您自行控制萬用字元。
:::

### NULL 檢查 {#null-checks}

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

### 範圍查詢 {#range-queries}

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

## 複雜查詢 {#complex-queries}

### OR 條件 {#or-conditions}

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

### 巢狀邏輯 {#nested-logic}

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

### 實務範例：電子商務商品搜尋 {#real-world-example-e-commerce-product-search}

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

## 排序 {#sorting}

### 單一欄位 {#single-column}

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

### 多個欄位 {#multiple-columns}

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

## 分頁 {#pagination}

### 偏移量分頁（Offset-Based Pagination） {#offset-based-pagination}

最適合：管理後台、內容管理系統、較小型的資料集。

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

### 游標分頁（Cursor-Based Pagination） {#cursor-based-pagination}

最適合：無限捲動（infinite scroll）、即時動態消息（real-time feeds）、大型資料集。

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

## 欄位選取 {#column-selection}

僅選取您需要的欄位以獲得更好的效能：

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

## 計數與存在性檢查 {#counting-and-existence}

### 計算筆數 {#count-records}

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

### 檢查是否存在 {#check-existence}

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

## 在交易（Transactions）中使用 {#working-with-transactions}

運算子在交易中也能無縫運作：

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

## 效能提示 {#performance-tips}

### 1. 使用索引 {#1-use-indexes}

確保您的資料庫針對 `where`、`orderBy` 與 `sort` 中使用的欄位建立了索引：

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. 限制結果數量 {#2-limit-results}

當您不需要所有資料列時，請務必使用 `limit`：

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

### 3. 僅選取需要的欄位 {#3-select-only-needed-columns}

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

### 4. 使用 count() 而非 find().length {#4-use-count-instead-of-findlength}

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

## 另請參閱 {#see-also}

- [查詢運算子參考](/zh-tw/docs/api/repository/operators) - 完整的運算子文件
- [分頁指南](/zh-tw/docs/guides/pagination) - 深入探討分頁模式
- [Repository API](/zh-tw/docs/api/repository) - 完整的 Repository 文件
