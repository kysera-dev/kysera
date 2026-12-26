---
title: "Melakukan Kueri Data"
description: "Panduan untuk melakukan kueri data dengan operator, pengurutan, dan paginasi"
slug: "/id/docs/guides/querying"
locale: "id"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Melakukan Kueri Data {#querying-data}

Panduan ini membahas cara melakukan kueri data secara efektif menggunakan operator bergaya MongoDB, pengurutan, dan fitur paginasi milik Kysera Repository.

## Kueri Dasar {#basic-queries}

### Kesetaraan Sederhana {#simple-equality}

Bentuk kueri paling sederhana menggunakan kesetaraan langsung:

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

### Kondisi Majemuk {#multiple-conditions}

Beberapa kondisi digabungkan menggunakan logika AND:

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

## Menggunakan Operator {#using-operators}

### Kueri Perbandingan {#comparison-queries}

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

### Kueri IN {#in-queries}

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

:::info{title="Semantik NULL MongoDB"}
`$ne` dan `$nin` mengikuti semantik MongoDB: baris dengan nilai kolom `NULL`
**akan cocok** (`$ne: 30` mengembalikan baris dengan `age = 40` *dan* baris dengan `age IS NULL`).
SQL biasa `<>` / `NOT IN` secara diam-diam akan mengabaikan baris NULL — Kysera mengompilasi
`(col <> ? OR col IS NULL)` untuk Anda. Untuk turut mengecualikan NULL, tambahkan `null` ke dalam
daftar (`$nin: [30, null]`) atau gabungkan dengan `$isNotNull: true`. Secara simetris,
`$in: [40, null]` juga mencocokkan baris NULL.
:::

:::warning{title="Nilai operator yang tidak valid akan melempar galat"}
Operator yang valid dengan nilai yang tidak sesuai format (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`) akan melempar `InvalidOperatorValueError` alih-alih
mengabaikan filter secara diam-diam. Filter yang diabaikan secara diam-diam akan mengembalikan seluruh isi
tabel — sebuah risiko kebocoran data.
:::

### Pencarian Teks {#text-search}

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

:::info{title="$ilike yang Portabel"}
`$ilike` dikompilasi menjadi `LOWER(column) LIKE LOWER(pattern)`, yang berfungsi pada setiap
dialek yang didukung (kata kunci bawaan `ILIKE` milik PostgreSQL tidak tersedia di
MySQL/SQLite/MSSQL). Jika Anda membutuhkan `ILIKE` bawaan PostgreSQL (misalnya untuk indeks
trigram), gunakan DAL atau kueri Kysely mentah.
:::

:::info{title="Escaping Pola LIKE"}
Operator `$contains`, `$startsWith`, dan `$endsWith` secara otomatis melakukan escape pada karakter khusus LIKE (`%`, `_`, `\`) di dalam input pengguna dan menambahkan klausa `ESCAPE '\'` pada SQL yang dihasilkan. Hal ini mencegah pencocokan wildcard yang tidak diinginkan saat input pengguna mengandung karakter-karakter tersebut.

Operator `$like` dan `$ilike` meneruskan pola apa adanya, sehingga Anda dapat mengontrol sendiri karakter wildcard-nya.
:::

### Pemeriksaan NULL {#null-checks}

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

### Kueri Rentang {#range-queries}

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

## Kueri Kompleks {#complex-queries}

### Kondisi OR {#or-conditions}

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

### Logika Bersarang {#nested-logic}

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

### Contoh Nyata: Pencarian Produk E-commerce {#real-world-example-e-commerce-product-search}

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

## Pengurutan {#sorting}

### Kolom Tunggal {#single-column}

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

### Banyak Kolom {#multiple-columns}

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

## Paginasi {#pagination}

### Paginasi Berbasis Offset {#offset-based-pagination}

Cocok untuk: Panel admin, manajemen konten, dataset berukuran lebih kecil.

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

### Paginasi Berbasis Kursor {#cursor-based-pagination}

Cocok untuk: Infinite scroll, feed real-time, dataset besar.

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

## Pemilihan Kolom {#column-selection}

Pilih hanya kolom yang Anda butuhkan demi performa yang lebih baik:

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

## Menghitung dan Memeriksa Keberadaan {#counting-and-existence}

### Menghitung Jumlah Data {#count-records}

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

### Memeriksa Keberadaan {#check-existence}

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

## Bekerja dengan Transaksi {#working-with-transactions}

Operator bekerja dengan mulus di dalam transaksi:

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

## Tips Performa {#performance-tips}

### 1. Gunakan Indeks {#1-use-indexes}

Pastikan basis data Anda memiliki indeks pada kolom yang digunakan dalam `where`, `orderBy`, dan `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Batasi Hasil {#2-limit-results}

Selalu gunakan `limit` saat Anda tidak membutuhkan seluruh data:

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

### 3. Pilih Hanya Kolom yang Dibutuhkan {#3-select-only-needed-columns}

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

### 4. Gunakan count() Alih-alih find().length {#4-use-count-instead-of-findlength}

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

## Lihat Juga {#see-also}

- [Referensi Operator Kueri](/id/docs/api/repository/operators) - Dokumentasi lengkap operator
- [Panduan Paginasi](/id/docs/guides/pagination) - Pola paginasi secara mendalam
- [API Repository](/id/docs/api/repository) - Dokumentasi lengkap repository
