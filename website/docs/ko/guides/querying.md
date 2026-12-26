---
title: "데이터 쿼리하기"
description: "연산자, 정렬 및 페이지네이션을 사용하여 데이터를 쿼리하는 가이드"
slug: "/ko/docs/guides/querying"
locale: "ko"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# 데이터 쿼리하기 {#querying-data}

이 가이드는 Kysera Repository의 MongoDB 스타일 연산자, 정렬 및 페이지네이션 기능을 사용하여 데이터를 효과적으로 쿼리하는 방법을 다룹니다.

## 기본 쿼리 {#basic-queries}

### 단순 동등 비교 {#simple-equality}

가장 간단한 쿼리 형태는 직접 동등 비교를 사용하는 것입니다:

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

### 다중 조건 {#multiple-conditions}

여러 조건은 AND로 결합됩니다:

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

## 연산자 사용하기 {#using-operators}

### 비교 쿼리 {#comparison-queries}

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

### IN 쿼리 {#in-queries}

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

:::info{title="MongoDB NULL 시맨틱"}
`$ne` 및 `$nin`은 MongoDB 시맨틱을 따릅니다: 컬럼이 `NULL`인 행도
**일치합니다** (`$ne: 30`은 `age = 40`인 행*과* `age IS NULL`인 행을 모두 반환합니다).
일반 SQL의 `<>` / `NOT IN`은 NULL 행을 조용히 제외하지만, Kysera는
`(col <> ? OR col IS NULL)`로 컴파일해 줍니다. NULL도 함께 제외하려면 목록에 `null`을 추가하거나(`$nin: [30, null]`) `$isNotNull: true`와 결합하세요. 대칭적으로 `$in: [40, null]` 역시 NULL 행과 일치합니다.
:::

:::warning{title="잘못된 형식의 연산자 값은 예외를 발생시킵니다"}
유효한 연산자에 잘못된 형식의 값(`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`)을 전달하면 필터를 조용히 무시하는 대신
`InvalidOperatorValueError`를 발생시킵니다. 필터가 조용히 무시되면 테이블 전체가 반환되어 데이터 노출 위험이 발생합니다.
:::

### 텍스트 검색 {#text-search}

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

:::info{title="이식 가능한 $ilike"}
`$ilike`는 `LOWER(column) LIKE LOWER(pattern)`으로 컴파일되어 지원되는 모든
방언(dialect)에서 동작합니다(PostgreSQL의 네이티브 `ILIKE` 키워드는 MySQL/SQLite/MSSQL에 존재하지 않습니다). 트라이그램(trigram) 인덱스 등을 위해 PostgreSQL의 네이티브 `ILIKE`가 필요하다면 DAL이나 원시 Kysely 쿼리를 사용하세요.
:::

:::info{title="LIKE 패턴 이스케이프 처리"}
`$contains`, `$startsWith`, `$endsWith` 연산자는 사용자 입력에 포함된 특수 LIKE 문자(`%`, `_`, `\`)를 자동으로 이스케이프하고 생성된 SQL에 `ESCAPE '\'` 절을 추가합니다. 이를 통해 사용자 입력에 이러한 문자가 포함되어 있을 때 의도치 않은 와일드카드 매칭이 발생하는 것을 방지합니다.

`$like` 및 `$ilike` 연산자는 패턴을 그대로 전달하므로 와일드카드를 직접 제어할 수 있습니다.
:::

### NULL 확인 {#null-checks}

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

### 범위 쿼리 {#range-queries}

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

## 복잡한 쿼리 {#complex-queries}

### OR 조건 {#or-conditions}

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

### 중첩 로직 {#nested-logic}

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

### 실전 예제: 이커머스 상품 검색 {#real-world-example-e-commerce-product-search}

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

## 정렬 {#sorting}

### 단일 컬럼 {#single-column}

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

### 다중 컬럼 {#multiple-columns}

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

## 페이지네이션 {#pagination}

### 오프셋 기반 페이지네이션 {#offset-based-pagination}

적합한 용도: 관리자 패널, 콘텐츠 관리, 소규모 데이터셋.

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

### 커서 기반 페이지네이션 {#cursor-based-pagination}

적합한 용도: 무한 스크롤, 실시간 피드, 대용량 데이터셋.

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

## 컬럼 선택 {#column-selection}

더 나은 성능을 위해 필요한 컬럼만 선택하세요:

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

## 카운팅 및 존재 여부 확인 {#counting-and-existence}

### 레코드 수 세기 {#count-records}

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

### 존재 여부 확인 {#check-existence}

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

## 트랜잭션과 함께 사용하기 {#working-with-transactions}

연산자는 트랜잭션 내에서도 매끄럽게 동작합니다:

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

## 성능 팁 {#performance-tips}

### 1. 인덱스 사용 {#1-use-indexes}

`where`, `orderBy`, `sort`에 사용되는 컬럼에 데이터베이스 인덱스가 있는지 확인하세요:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. 결과 제한 {#2-limit-results}

모든 레코드가 필요하지 않다면 항상 `limit`을 사용하세요:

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

### 3. 필요한 컬럼만 선택 {#3-select-only-needed-columns}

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

### 4. find().length 대신 count() 사용 {#4-use-count-instead-of-findlength}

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

## 참고 자료 {#see-also}

- [쿼리 연산자 레퍼런스](/ko/docs/api/repository/operators) - 전체 연산자 문서
- [페이지네이션 가이드](/ko/docs/guides/pagination) - 심층 페이지네이션 패턴
- [Repository API](/ko/docs/api/repository) - 전체 리포지토리 문서
