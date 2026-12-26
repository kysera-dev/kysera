---
title: "Запити до даних"
description: "Посібник із виконання запитів до даних за допомогою операторів, сортування та пагінації"
slug: "/uk/docs/guides/querying"
locale: "uk"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Запити до даних {#querying-data}

Цей посібник пояснює, як ефективно виконувати запити до даних за допомогою операторів у стилі MongoDB, сортування та пагінації в Kysera Repository.

## Базові запити {#basic-queries}

### Проста рівність {#simple-equality}

Найпростіша форма запиту використовує пряму рівність:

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

### Кілька умов {#multiple-conditions}

Кілька умов об'єднуються через AND:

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

## Використання операторів {#using-operators}

### Запити з порівнянням {#comparison-queries}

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

### Запити IN {#in-queries}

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

:::info{title="Семантика NULL у MongoDB"}
`$ne` та `$nin` дотримуються семантики MongoDB: рядки, де значення стовпця є `NULL`,
**відповідають умові** (`$ne: 30` повертає рядки з `age = 40` *і* рядки з `age IS NULL`).
Звичайні SQL `<>` / `NOT IN` мовчки відкидали б рядки з NULL — Kysera компілює
`(col <> ? OR col IS NULL)` за вас. Щоб також виключити NULL, додайте `null` до
списку (`$nin: [30, null]`) або поєднайте з `$isNotNull: true`. Симетрично,
`$in: [40, null]` також знаходить рядки з NULL.
:::

:::warning{title="Некоректні значення операторів викидають помилку"}
Коректний оператор із некоректним значенням (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`) викидає `InvalidOperatorValueError` замість
мовчазного ігнорування фільтра. Мовчазне ігнорування фільтра повернуло б усю
таблицю — що є ризиком витоку даних.
:::

### Пошук за текстом {#text-search}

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

:::info{title="Переносимий оператор $ilike"}
`$ilike` компілюється в `LOWER(column) LIKE LOWER(pattern)`, що працює в кожному
підтримуваному діалекті (нативне ключове слово `ILIKE` з PostgreSQL не існує в
MySQL/SQLite/MSSQL). Якщо вам потрібен нативний `ILIKE` у PostgreSQL (наприклад, для триграмних
індексів), перейдіть до DAL або сирого запиту Kysely.
:::

:::info{title="Екранування шаблонів LIKE"}
Оператори `$contains`, `$startsWith` та `$endsWith` автоматично екранують спеціальні символи LIKE (`%`, `_`, `\`) у введених користувачем даних і додають вираз `ESCAPE '\'` до згенерованого SQL. Це запобігає небажаному збігу за шаблоном, коли введення користувача містить ці символи.

Оператори `$like` та `$ilike` передають шаблон без змін, тож ви самі керуєте символами підстановки (wildcards).
:::

### Перевірки на NULL {#null-checks}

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

### Діапазонні запити {#range-queries}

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

## Складні запити {#complex-queries}

### Умови OR {#or-conditions}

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

### Вкладена логіка {#nested-logic}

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

### Практичний приклад: пошук товарів в електронній комерції {#real-world-example-e-commerce-product-search}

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

## Сортування {#sorting}

### Один стовпець {#single-column}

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

### Кілька стовпців {#multiple-columns}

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

## Пагінація {#pagination}

### Пагінація зі зміщенням (Offset-Based) {#offset-based-pagination}

Найкраще підходить для: адміністративних панелей, систем керування контентом, невеликих наборів даних.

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

### Курсорна пагінація (Cursor-Based) {#cursor-based-pagination}

Найкраще підходить для: нескінченного прокручування, стрічок у реальному часі, великих наборів даних.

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

## Вибір стовпців {#column-selection}

Вибирайте лише потрібні стовпці для кращої продуктивності:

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

## Підрахунок і перевірка існування {#counting-and-existence}

### Підрахунок записів {#count-records}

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

### Перевірка існування {#check-existence}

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

## Робота з транзакціями {#working-with-transactions}

Оператори безперешкодно працюють у межах транзакцій:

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

## Поради щодо продуктивності {#performance-tips}

### 1. Використовуйте індекси {#1-use-indexes}

Переконайтеся, що у вашій базі даних є індекси на стовпцях, які використовуються у `where`, `orderBy` та `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Обмежуйте результати {#2-limit-results}

Завжди використовуйте `limit`, коли вам не потрібні всі записи:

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

### 3. Вибирайте лише необхідні стовпці {#3-select-only-needed-columns}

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

### 4. Використовуйте count() замість find().length {#4-use-count-instead-of-findlength}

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

## Дивіться також {#see-also}

- [Довідник операторів запитів](/uk/docs/api/repository/operators) — повна документація щодо операторів
- [Посібник із пагінації](/uk/docs/guides/pagination) — патерни пагінації в деталях
- [API репозиторію](/uk/docs/api/repository) — повна документація репозиторію
