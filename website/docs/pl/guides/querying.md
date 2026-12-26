---
title: "Odpytywanie danych"
description: "Przewodnik po odpytywaniu danych z użyciem operatorów, sortowania i paginacji"
slug: "/pl/docs/guides/querying"
locale: "pl"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Odpytywanie danych {#querying-data}

Ten przewodnik opisuje, jak efektywnie odpytywać dane za pomocą operatorów w stylu MongoDB, sortowania oraz funkcji paginacji w Kysera Repository.

## Podstawowe zapytania {#basic-queries}

### Prosta równość {#simple-equality}

Najprostsza forma odpytywania wykorzystuje bezpośrednie porównanie równości:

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

### Wiele warunków {#multiple-conditions}

Wiele warunków jest łączonych operatorem AND:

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

## Używanie operatorów {#using-operators}

### Zapytania porównujące {#comparison-queries}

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

### Zapytania IN {#in-queries}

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

:::info{title="Semantyka wartości NULL w MongoDB"}
Operatory `$ne` oraz `$nin` działają zgodnie z semantyką MongoDB: wiersze, w których kolumna ma wartość `NULL`, **pasują** do warunku (`$ne: 30` zwraca wiersze z `age = 40` *oraz* wiersze z `age IS NULL`).
Zwykłe SQL `<>` / `NOT IN` po cichu odrzuciłoby wiersze z `NULL` — Kysera kompiluje to za Ciebie jako `(col <> ? OR col IS NULL)`. Aby wykluczyć również wartości `NULL`, dodaj `null` do listy (`$nin: [30, null]`) albo połącz z `$isNotNull: true`. Symetrycznie, `$in: [40, null]` dopasowuje także wiersze z `NULL`.
:::

:::warning{title="Nieprawidłowe wartości operatorów rzucają wyjątek"}
Prawidłowy operator z nieprawidłowo sformatowaną wartością (`$between: [30]`, `$isNull: 'yes'`, `$contains: null`, `$in: 'oops'`) rzuca `InvalidOperatorValueError` zamiast po cichu odrzucać filtr. Po cichu odrzucony filtr zwróciłby całą tabelę — co stanowiłoby ryzyko wycieku danych.
:::

### Wyszukiwanie tekstowe {#text-search}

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

:::info{title="Przenośny operator $ilike"}
`$ilike` kompiluje się do `LOWER(column) LIKE LOWER(pattern)`, co działa w każdym obsługiwanym dialekcie (natywne słowo kluczowe `ILIKE` z PostgreSQL nie istnieje w MySQL/SQLite/MSSQL). Jeśli potrzebujesz natywnego `ILIKE` w PostgreSQL (np. dla indeksów trigramowych), zejdź do warstwy DAL lub użyj surowego zapytania Kysely.
:::

:::info{title="Escapowanie wzorców LIKE"}
Operatory `$contains`, `$startsWith` oraz `$endsWith` automatycznie escapują znaki specjalne LIKE (`%`, `_`, `\`) w danych wejściowych użytkownika i dodają klauzulę `ESCAPE '\'` do wygenerowanego SQL. Zapobiega to niezamierzonemu dopasowaniu znaków wieloznacznych (wildcards), gdy dane wejściowe zawierają te znaki.

Operatory `$like` oraz `$ilike` przekazują wzorzec bez zmian, dzięki czemu sam kontrolujesz znaki wieloznaczne.
:::

### Sprawdzanie wartości NULL {#null-checks}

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

### Zapytania zakresowe {#range-queries}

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

## Złożone zapytania {#complex-queries}

### Warunki OR {#or-conditions}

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

### Logika zagnieżdżona {#nested-logic}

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

### Praktyczny przykład: wyszukiwanie produktów w e-commerce {#real-world-example-e-commerce-product-search}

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

## Sortowanie {#sorting}

### Pojedyncza kolumna {#single-column}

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

### Wiele kolumn {#multiple-columns}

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

## Paginacja {#pagination}

### Paginacja oparta na offsecie {#offset-based-pagination}

Najlepsza do: paneli administracyjnych, zarządzania treścią, mniejszych zbiorów danych.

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

### Paginacja oparta na kursorze {#cursor-based-pagination}

Najlepsza do: nieskończonego przewijania (infinite scroll), kanałów czasu rzeczywistego, dużych zbiorów danych.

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

## Wybór kolumn {#column-selection}

Wybieraj tylko te kolumny, których potrzebujesz, aby uzyskać lepszą wydajność:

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

## Zliczanie i sprawdzanie istnienia {#counting-and-existence}

### Zliczanie rekordów {#count-records}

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

### Sprawdzanie istnienia {#check-existence}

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

## Praca z transakcjami {#working-with-transactions}

Operatory działają bezproblemowo wewnątrz transakcji:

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

## Wskazówki dotyczące wydajności {#performance-tips}

### 1. Używaj indeksów {#1-use-indexes}

Upewnij się, że Twoja baza danych ma indeksy na kolumnach używanych w `where`, `orderBy` oraz `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Ograniczaj wyniki {#2-limit-results}

Zawsze używaj `limit`, gdy nie potrzebujesz wszystkich rekordów:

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

### 3. Wybieraj tylko potrzebne kolumny {#3-select-only-needed-columns}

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

### 4. Używaj count() zamiast find().length {#4-use-count-instead-of-findlength}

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

## Zobacz także {#see-also}

- [Dokumentacja operatorów zapytań](/pl/docs/api/repository/operators) - Kompletna dokumentacja operatorów
- [Przewodnik po paginacji](/pl/docs/guides/pagination) - Dogłębne omówienie wzorców paginacji
- [API Repository](/pl/docs/api/repository) - Pełna dokumentacja repozytorium
