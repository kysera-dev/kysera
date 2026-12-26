---
title: "Veri Sorgulama"
description: "Operatörler, sıralama ve sayfalama ile veri sorgulama rehberi"
slug: "/tr/docs/guides/querying"
locale: "tr"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Veri Sorgulama {#querying-data}

Bu rehber, Kysera Repository'nin MongoDB tarzı operatörlerini, sıralama ve sayfalama özelliklerini kullanarak nasıl etkili bir şekilde veri sorgulanacağını kapsar.

## Temel Sorgular {#basic-queries}

### Basit Eşitlik {#simple-equality}

Sorgulamanın en basit biçimi doğrudan eşitlik kullanır:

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

### Çoklu Koşullar {#multiple-conditions}

Çoklu koşullar AND ile birleştirilir:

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

## Operatörleri Kullanma {#using-operators}

### Karşılaştırma Sorguları {#comparison-queries}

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

### IN Sorguları {#in-queries}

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

:::info{title="MongoDB NULL semantiği"}
`$ne` ve `$nin` operatörleri MongoDB semantiğini izler: sütunun `NULL` olduğu satırlar
**eşleşir** (`$ne: 30`, `age = 40` olan satırları *ve* `age IS NULL` olan satırları döndürür).
Düz SQL `<>` / `NOT IN` NULL satırları sessizce elerdi — Kysera sizin için
`(col <> ? OR col IS NULL)` şeklinde derler. NULL değerlerini de hariç tutmak için listeye `null` ekleyin
(`$nin: [30, null]`) veya `$isNotNull: true` ile birleştirin. Simetrik olarak,
`$in: [40, null]` da NULL satırlarla eşleşir.
:::

:::warning{title="Hatalı biçimlendirilmiş operatör değerleri hata fırlatır"}
Hatalı biçimlendirilmiş bir değere sahip geçerli bir operatör (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`), filtreyi sessizce düşürmek yerine `InvalidOperatorValueError` fırlatır.
Sessizce düşürülen bir filtre tüm tabloyu döndürür — bu da bir veri sızıntısı tehlikesidir.
:::

### Metin Arama {#text-search}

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

:::info{title="Taşınabilir $ilike"}
`$ilike`, desteklenen tüm diyalektlerde çalışan `LOWER(column) LIKE LOWER(pattern)` ifadesine derlenir
(PostgreSQL'in yerel `ILIKE` anahtar sözcüğü MySQL/SQLite/MSSQL'de mevcut değildir).
PostgreSQL'in yerel `ILIKE` operatörüne ihtiyacınız varsa (örneğin trigram indeksleri için),
DAL'a veya ham bir Kysely sorgusuna inin.
:::

:::info{title="LIKE Deseni Kaçış İşlemi"}
`$contains`, `$startsWith` ve `$endsWith` operatörleri, kullanıcı girdisindeki özel LIKE karakterlerinden (`%`, `_`, `\`) otomatik olarak kaçar ve oluşturulan SQL'e bir `ESCAPE '\'` yan tümcesi ekler. Bu, kullanıcı girdisi bu karakterleri içerdiğinde istenmeyen joker karakter eşleşmelerini önler.

`$like` ve `$ilike` operatörleri deseni olduğu gibi geçirir, böylece joker karakterleri kendiniz kontrol edersiniz.
:::

### NULL Kontrolleri {#null-checks}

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

### Aralık Sorguları {#range-queries}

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

## Karmaşık Sorgular {#complex-queries}

### OR Koşulları {#or-conditions}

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

### İç İçe Mantık {#nested-logic}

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

### Gerçek Dünya Örneği: E-ticaret Ürün Arama {#real-world-example-e-commerce-product-search}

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

## Sıralama {#sorting}

### Tek Sütun {#single-column}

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

### Çoklu Sütunlar {#multiple-columns}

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

## Sayfalama {#pagination}

### Offset Tabanlı Sayfalama {#offset-based-pagination}

En uygun kullanım alanları: Yönetim panelleri, içerik yönetimi, daha küçük veri kümeleri.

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

### İmleç Tabanlı Sayfalama {#cursor-based-pagination}

En uygun kullanım alanları: Sonsuz kaydırma (infinite scroll), gerçek zamanlı akışlar, büyük veri kümeleri.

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

## Sütun Seçimi {#column-selection}

Daha iyi performans için yalnızca ihtiyacınız olan sütunları seçin:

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

## Sayma ve Varlık Kontrolü {#counting-and-existence}

### Kayıtları Sayma {#count-records}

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

### Varlık Kontrolü {#check-existence}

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

## Transaction'lar ile Çalışma {#working-with-transactions}

Operatörler transaction'lar içinde sorunsuz bir şekilde çalışır:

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

## Performans İpuçları {#performance-tips}

### 1. İndeksleri Kullanın {#1-use-indexes}

Veritabanınızın `where`, `orderBy` ve `sort` içinde kullanılan sütunlarda indekslere sahip olduğundan emin olun:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Sonuçları Sınırlayın {#2-limit-results}

Tüm kayıtlara ihtiyacınız olmadığında her zaman `limit` kullanın:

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

### 3. Yalnızca Gereken Sütunları Seçin {#3-select-only-needed-columns}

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

### 4. find().length Yerine count() Kullanın {#4-use-count-instead-of-findlength}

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

## Ayrıca Bakınız {#see-also}

- [Sorgu Operatörleri Başvurusu](/tr/docs/api/repository/operators) - Eksiksiz operatör dokümantasyonu
- [Sayfalama Rehberi](/tr/docs/guides/pagination) - Derinlemesine sayfalama desenleri
- [Repository API](/tr/docs/api/repository) - Tam repository dokümantasyonu
