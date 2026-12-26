---
title: "データのクエリ"
description: "演算子、ソート、ページネーションを使ったデータクエリのガイド"
slug: "/ja/docs/guides/querying"
locale: "ja"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# データのクエリ {#querying-data}

このガイドでは、Kysera Repository の MongoDB スタイル演算子、ソート、ページネーション機能を使って効果的にデータをクエリする方法について説明します。

## 基本的なクエリ {#basic-queries}

### 単純な等価条件 {#simple-equality}

最もシンプルなクエリ形式は、直接的な等価比較を使用します。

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

### 複数条件 {#multiple-conditions}

複数の条件は AND で結合されます。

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

## 演算子の使用 {#using-operators}

### 比較クエリ {#comparison-queries}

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

### IN クエリ {#in-queries}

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

:::info{title="MongoDB の NULL セマンティクス"}
`$ne` と `$nin` は MongoDB のセマンティクスに従います。つまり、カラムが `NULL` の行も**一致します**（`$ne: 30` は `age = 40` の行と `age IS NULL` の行の*両方*を返します）。素の SQL の `<>` / `NOT IN` では NULL の行が暗黙的に除外されてしまいますが、Kysera は内部で `(col <> ? OR col IS NULL)` にコンパイルします。NULL も除外したい場合は、リストに `null` を追加する（`$nin: [30, null]`）か、`$isNotNull: true` と組み合わせてください。対称的に、`$in: [40, null]` も NULL の行に一致します。
:::

:::warning{title="不正な形式の演算子値はエラーをスローします"}
有効な演算子に対して不正な形式の値（`$between: [30]`、`$isNull: 'yes'`、`$contains: null`、`$in: 'oops'`）が渡された場合、フィルターを暗黙的に無視するのではなく `InvalidOperatorValueError` をスローします。フィルターが暗黙的に無視されるとテーブル全体が返されてしまい、データ漏洩のリスクにつながるためです。
:::

### テキスト検索 {#text-search}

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

:::info{title="ポータブルな $ilike"}
`$ilike` は `LOWER(column) LIKE LOWER(pattern)` にコンパイルされるため、サポートされているすべての SQL 方言で動作します（PostgreSQL ネイティブの `ILIKE` キーワードは MySQL/SQLite/MSSQL には存在しません）。トライグラムインデックスなどのために PostgreSQL ネイティブの `ILIKE` が必要な場合は、DAL または生の Kysely クエリを使用してください。
:::

:::info{title="LIKE パターンのエスケープ"}
`$contains`、`$startsWith`、`$endsWith` 演算子は、ユーザー入力内の特殊な LIKE 文字（`%`、`_`、`\`）を自動的にエスケープし、生成される SQL に `ESCAPE '\'` 句を追加します。これにより、ユーザー入力にこれらの文字が含まれている場合の意図しないワイルドカード一致を防ぎます。

`$like` と `$ilike` 演算子はパターンをそのまま渡すため、ワイルドカードを自分で制御できます。
:::

### NULL チェック {#null-checks}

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

### 範囲クエリ {#range-queries}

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

## 複雑なクエリ {#complex-queries}

### OR 条件 {#or-conditions}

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

### ネストされたロジック {#nested-logic}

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

### 実例: Eコマースの商品検索 {#real-world-example-e-commerce-product-search}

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

## ソート {#sorting}

### 単一カラム {#single-column}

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

### 複数カラム {#multiple-columns}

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

## ページネーション {#pagination}

### オフセットベースのページネーション {#offset-based-pagination}

適した用途: 管理画面、コンテンツ管理、小規模なデータセット。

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

### カーソルベースのページネーション {#cursor-based-pagination}

適した用途: 無限スクロール、リアルタイムフィード、大規模なデータセット。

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

## カラムの選択 {#column-selection}

パフォーマンス向上のため、必要なカラムのみを選択します。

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

## 件数取得と存在確認 {#counting-and-existence}

### レコード数のカウント {#count-records}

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

### 存在確認 {#check-existence}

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

## トランザクションでの操作 {#working-with-transactions}

演算子はトランザクション内でもシームレスに動作します。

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

## パフォーマンスのヒント {#performance-tips}

### 1. インデックスの使用 {#1-use-indexes}

`where`、`orderBy`、`sort` で使用するカラムにデータベースインデックスが設定されていることを確認してください。

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. 結果の制限 {#2-limit-results}

すべてのレコードが必要でない場合は、常に `limit` を使用してください。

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

### 3. 必要なカラムのみを選択 {#3-select-only-needed-columns}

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

### 4. find().length ではなく count() を使用 {#4-use-count-instead-of-findlength}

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

## 関連項目 {#see-also}

- [クエリ演算子リファレンス](/ja/docs/api/repository/operators) - 完全な演算子ドキュメント
- [ページネーションガイド](/ja/docs/guides/pagination) - ページネーションパターンの詳細解説
- [Repository API](/ja/docs/api/repository) - リポジトリの完全なドキュメント
