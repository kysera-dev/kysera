---
title: "Daten abfragen"
description: "Leitfaden zum Abfragen von Daten mit Operatoren, Sortierung und Paginierung"
slug: "/de/docs/guides/querying"
locale: "de"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Daten abfragen {#querying-data}

Dieser Leitfaden zeigt, wie du Daten effektiv mit den MongoDB-ähnlichen Operatoren, der Sortierung und den Paginierungsfunktionen des Kysera-Repositorys abfragst.

## Einfache Abfragen {#basic-queries}

### Einfache Gleichheitsprüfung {#simple-equality}

Die einfachste Form einer Abfrage verwendet direkte Gleichheitsvergleiche:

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

### Mehrere Bedingungen {#multiple-conditions}

Mehrere Bedingungen werden mit AND verknüpft:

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

## Operatoren verwenden {#using-operators}

### Vergleichsabfragen {#comparison-queries}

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

### IN-Abfragen {#in-queries}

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

:::info{title="MongoDB-NULL-Semantik"}
`$ne` und `$nin` folgen der MongoDB-Semantik: Zeilen, in denen die Spalte `NULL` ist, **treffen zu** (`$ne: 30` liefert Zeilen mit `age = 40` *und* Zeilen mit `age IS NULL`). Reines SQL `<>` / `NOT IN` würde NULL-Zeilen stillschweigend verwerfen – Kysera kompiliert für dich `(col <> ? OR col IS NULL)`. Um auch NULL-Werte auszuschließen, füge `null` zur Liste hinzu (`$nin: [30, null]`) oder kombiniere mit `$isNotNull: true`. Analog dazu passt `$in: [40, null]` ebenfalls auf NULL-Zeilen.
:::

:::warning{title="Fehlerhafte Operatorwerte werfen einen Fehler"}
Ein gültiger Operator mit einem fehlerhaften Wert (`$between: [30]`, `$isNull: 'yes'`, `$contains: null`, `$in: 'oops'`) wirft `InvalidOperatorValueError`, anstatt den Filter stillschweigend zu verwerfen. Ein stillschweigend verworfener Filter würde die gesamte Tabelle zurückgeben – ein Risiko für unbeabsichtigte Datenoffenlegung.
:::

### Textsuche {#text-search}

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

:::info{title="Portables $ilike"}
`$ilike` wird zu `LOWER(column) LIKE LOWER(pattern)` kompiliert, was in jedem unterstützten Dialekt funktioniert (das native `ILIKE`-Schlüsselwort von PostgreSQL existiert in MySQL/SQLite/MSSQL nicht). Wenn du das native `ILIKE` von PostgreSQL benötigst (z. B. für Trigram-Indizes), greife auf den DAL oder eine rohe Kysely-Abfrage zurück.
:::

:::info{title="Maskierung von LIKE-Mustern"}
Die Operatoren `$contains`, `$startsWith` und `$endsWith` maskieren automatisch spezielle LIKE-Zeichen (`%`, `_`, `\`) in Benutzereingaben und fügen dem generierten SQL eine `ESCAPE '\'`-Klausel hinzu. Das verhindert unbeabsichtigte Wildcard-Treffer, wenn Benutzereingaben diese Zeichen enthalten.

Die Operatoren `$like` und `$ilike` reichen das Muster unverändert durch, sodass du die Wildcards selbst steuerst.
:::

### NULL-Prüfungen {#null-checks}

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

### Bereichsabfragen {#range-queries}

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

## Komplexe Abfragen {#complex-queries}

### OR-Bedingungen {#or-conditions}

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

### Verschachtelte Logik {#nested-logic}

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

### Praxisbeispiel: E-Commerce-Produktsuche {#real-world-example-e-commerce-product-search}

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

## Sortierung {#sorting}

### Einzelne Spalte {#single-column}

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

### Mehrere Spalten {#multiple-columns}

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

## Paginierung {#pagination}

### Offset-basierte Paginierung {#offset-based-pagination}

Am besten geeignet für: Admin-Panels, Content-Management, kleinere Datenmengen.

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

### Cursor-basierte Paginierung {#cursor-based-pagination}

Am besten geeignet für: Infinite Scroll, Echtzeit-Feeds, große Datenmengen.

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

## Spaltenauswahl {#column-selection}

Wähle für bessere Performance nur die Spalten aus, die du benötigst:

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

## Zählen und Existenzprüfung {#counting-and-existence}

### Datensätze zählen {#count-records}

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

### Existenz prüfen {#check-existence}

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

## Arbeit mit Transaktionen {#working-with-transactions}

Operatoren funktionieren nahtlos innerhalb von Transaktionen:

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

## Performance-Tipps {#performance-tips}

### 1. Indizes verwenden {#1-use-indexes}

Stelle sicher, dass deine Datenbank über Indizes auf Spalten verfügt, die in `where`, `orderBy` und `sort` verwendet werden:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Ergebnisse begrenzen {#2-limit-results}

Verwende immer `limit`, wenn du nicht alle Datensätze benötigst:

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

### 3. Nur benötigte Spalten auswählen {#3-select-only-needed-columns}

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

### 4. count() statt find().length verwenden {#4-use-count-instead-of-findlength}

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

## Siehe auch {#see-also}

- [Referenz der Abfrageoperatoren](/de/docs/api/repository/operators) – Vollständige Operatordokumentation
- [Paginierungs-Leitfaden](/de/docs/guides/pagination) – Paginierungsmuster im Detail
- [Repository-API](/de/docs/api/repository) – Vollständige Repository-Dokumentation
