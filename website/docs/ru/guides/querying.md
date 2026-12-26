---
title: "Выборка данных"
description: "Руководство по выборке данных с использованием операторов, сортировки и пагинации"
slug: "/ru/docs/guides/querying"
locale: "ru"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Выборка данных {#querying-data}

В этом руководстве показано, как эффективно запрашивать данные с помощью операторов в стиле MongoDB, сортировки и пагинации в Kysera Repository.

## Базовые запросы {#basic-queries}

### Простое равенство {#simple-equality}

Простейшая форма запроса использует прямое сравнение на равенство:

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

### Несколько условий {#multiple-conditions}

Несколько условий объединяются через AND:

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

## Использование операторов {#using-operators}

### Запросы сравнения {#comparison-queries}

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

### Запросы IN {#in-queries}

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

:::info{title="Семантика NULL в стиле MongoDB"}
`$ne` и `$nin` следуют семантике MongoDB: строки, в которых значение столбца равно `NULL`,
**подпадают под условие** (`$ne: 30` вернёт строки с `age = 40` *и* строки с `age IS NULL`).
Обычные SQL-выражения `<>` / `NOT IN` незаметно отбросили бы строки с NULL — Kysera сама формирует
`(col <> ? OR col IS NULL)`. Чтобы также исключить NULL, добавьте `null` в
список (`$nin: [30, null]`) или объедините условие с `$isNotNull: true`. Симметрично,
`$in: [40, null]` также включает строки с NULL.
:::

:::warning{title="Некорректные значения операторов вызывают ошибку"}
Корректный оператор с некорректным значением (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`) выбрасывает `InvalidOperatorValueError` вместо того, чтобы
молча отбросить фильтр. Молчаливый пропуск фильтра вернул бы всю таблицу — а это
угроза утечки данных.
:::

### Поиск по тексту {#text-search}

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

:::info{title="Переносимый оператор $ilike"}
`$ilike` компилируется в `LOWER(column) LIKE LOWER(pattern)` и работает во всех
поддерживаемых диалектах (встроенного ключевого слова `ILIKE` из PostgreSQL нет в
MySQL/SQLite/MSSQL). Если вам нужен нативный `ILIKE` в PostgreSQL (например, для триграммных
индексов), перейдите на DAL или прямой запрос Kysely.
:::

:::info{title="Экранирование шаблонов LIKE"}
Операторы `$contains`, `$startsWith` и `$endsWith` автоматически экранируют специальные символы LIKE (`%`, `_`, `\`) во входных данных пользователя и добавляют конструкцию `ESCAPE '\'` в сгенерированный SQL. Это предотвращает непреднамеренное срабатывание подстановочных символов, если пользовательский ввод содержит такие знаки.

Операторы `$like` и `$ilike` передают шаблон без изменений, поэтому вы сами управляете подстановочными символами.
:::

### Проверки NULL {#null-checks}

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

### Запросы по диапазону {#range-queries}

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

## Сложные запросы {#complex-queries}

### Условия OR {#or-conditions}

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

### Вложенная логика {#nested-logic}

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

### Практический пример: поиск товаров в интернет-магазине {#real-world-example-e-commerce-product-search}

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

## Сортировка {#sorting}

### По одному столбцу {#single-column}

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

### По нескольким столбцам {#multiple-columns}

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

## Пагинация {#pagination}

### Пагинация со смещением (offset) {#offset-based-pagination}

Лучше всего подходит для административных панелей, систем управления контентом и небольших наборов данных.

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

### Курсорная пагинация {#cursor-based-pagination}

Лучше всего подходит для бесконечной прокрутки, лент в реальном времени и больших наборов данных.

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

## Выбор столбцов {#column-selection}

Выбирайте только нужные столбцы для повышения производительности:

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

## Подсчёт и проверка существования {#counting-and-existence}

### Подсчёт записей {#count-records}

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

### Проверка существования {#check-existence}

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

## Работа с транзакциями {#working-with-transactions}

Операторы бесшовно работают внутри транзакций:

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

## Советы по производительности {#performance-tips}

### 1. Используйте индексы {#1-use-indexes}

Убедитесь, что в базе данных созданы индексы на столбцах, используемых в `where`, `orderBy` и `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Ограничивайте число результатов {#2-limit-results}

Всегда используйте `limit`, когда вам не нужны все записи:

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

### 3. Выбирайте только необходимые столбцы {#3-select-only-needed-columns}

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

### 4. Используйте count() вместо find().length {#4-use-count-instead-of-findlength}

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

## См. также {#see-also}

- [Справочник операторов запросов](/ru/docs/api/repository/operators) — полная документация по операторам
- [Руководство по пагинации](/ru/docs/guides/pagination) — подробный разбор паттернов пагинации
- [API Repository](/ru/docs/api/repository) — полная документация по Repository
