---
title: "Operator Kueri"
description: "Operator kueri bergaya MongoDB untuk pemfilteran yang type-safe dan ekspresif"
slug: "/id/docs/api/repository/operators"
locale: "id"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Operator Kueri {#query-operators}

Kysera Repository menyediakan operator kueri bergaya MongoDB untuk pemfilteran yang ekspresif dan type-safe. Operator ini memungkinkan penulisan kueri yang kompleks sambil tetap mempertahankan type safety TypeScript secara penuh.

## Ikhtisar {#overview}

Alih-alih menulis kondisi SQL mentah, Anda dapat menggunakan operator yang intuitif:

<!-- doc-snippet: skip -->
```typescript
// Without operators (simple equality only)
const users = await repo.find({ where: { status: 'active' } })

// With operators (full flexibility)
const users = await repo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] },
    email: { $like: '%@company.com' }
  },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})
```

## Antarmuka FindOptions {#findoptions-interface}

```typescript
interface FindOptions<Entity, Cols extends keyof Entity = keyof Entity> {
  /** Filter conditions with operator support (plain records allowed for dynamic conditions) */
  where?: WhereClause<Entity> | Record<string, unknown>
  /** Column to sort by (single column shorthand; strings are validated as plain SQL identifiers) */
  orderBy?: keyof Entity | string
  /** Sort direction (used with orderBy) */
  orderDirection?: 'asc' | 'desc'
  /** Multiple sort specifications */
  sort?: Array<{ column: keyof Entity; direction: 'asc' | 'desc' }>
  /** Columns to select (type-safe column selection) */
  select?: Cols[]
  /** Maximum number of results */
  limit?: number
  /** Number of results to skip */
  offset?: number
}
```

## Operator yang Didukung {#supported-operators}

### Operator Perbandingan {#comparison-operators}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$eq` | `=` | Sama dengan (bentuk eksplisit) |
| `$ne` | `<>` or `IS NOT` | Tidak sama dengan |
| `$gt` | `>` | Lebih besar dari |
| `$gte` | `>=` | Lebih besar dari atau sama dengan |
| `$lt` | `<` | Lebih kecil dari |
| `$lte` | `<=` | Lebih kecil dari atau sama dengan |

:::info{title="Semantik NULL MongoDB"}
`$ne` dan `$nin` mengikuti semantik MongoDB: baris dengan kolom bernilai `NULL` **cocok**.
Kysera mengompilasi `$ne` menjadi `(col <> ? OR col IS NULL)` dan `$nin` menjadi
`(col NOT IN (...) OR col IS NULL)` — SQL biasa `<>` / `NOT IN` akan mengabaikan
baris `NULL` secara diam-diam. Untuk turut mengecualikan `NULL`, tambahkan `null` ke dalam daftar (`$nin: [x, null]`) atau
kombinasikan dengan `$isNotNull: true`. Secara simetris, `$in: [x, null]` mencocokkan baris `NULL`,
dan `$ne: null` dikompilasi menjadi `IS NOT NULL`.
:::

```typescript
// Explicit equality
const user = await repo.find({ where: { id: { $eq: 5 } } })

// Not equal
const nonAdmins = await repo.find({ where: { role: { $ne: 'admin' } } })

// Range comparison
const adults = await repo.find({
  where: {
    age: { $gte: 18 }
  }
})

// Combined range (implicit AND)
const workingAge = await repo.find({
  where: {
    age: { $gte: 18, $lte: 65 }
  }
})
```

### Operator Array {#array-operators}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$in` | `IN (...)` | Nilai berada di dalam array |
| `$nin` | `NOT IN (...)` | Nilai tidak berada di dalam array |

```typescript
// Find users with specific statuses
const activeUsers = await repo.find({
  where: {
    status: { $in: ['active', 'verified', 'premium'] }
  }
})

// Exclude certain roles
const regularUsers = await repo.find({
  where: {
    role: { $nin: ['admin', 'superadmin', 'moderator'] }
  }
})

// Empty array handling
const noMatch = await repo.find({
  where: { status: { $in: [] } }  // Returns empty array
})

const allMatch = await repo.find({
  where: { status: { $nin: [] } }  // Returns all records
})
```

### Operator String {#string-operators}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$like` | `LIKE` | Pola SQL LIKE (gunakan `%` untuk wildcard) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE tidak peka huruf besar/kecil (semua dialek) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Mengandung substring (di-escape otomatis) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Dimulai dengan nilai (di-escape otomatis) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Diakhiri dengan nilai (di-escape otomatis) |

**Escape LIKE:**

Operator `$contains`, `$startsWith`, dan `$endsWith` secara otomatis melakukan escape pada karakter khusus LIKE (`%`, `_`, `\`) dalam nilai yang diberikan. Hal ini mencegah input pengguna ditafsirkan sebagai pola wildcard. SQL yang dihasilkan menggunakan klausa `ESCAPE '\'`.

Sebagai contoh, `{ title: { $contains: '100%' } }` akan mencocokkan string literal `100%` alih-alih memperlakukan `%` sebagai wildcard.

Operator `$like` dan `$ilike` **tidak** melakukan escape pada karakter khusus, sehingga Anda dapat menggunakan `%` dan `_` sebagai wildcard secara sengaja.

```typescript
// LIKE pattern (no escaping - wildcards work)
const gmailUsers = await repo.find({
  where: {
    email: { $like: '%@gmail.com' }
  }
})

// Case-insensitive search (all dialects, no escaping)
const johns = await repo.find({
  where: {
    name: { $ilike: '%john%' }
  }
})

// Contains substring (special characters are escaped)
const searchResults = await repo.find({
  where: {
    title: { $contains: 'typescript' }
  }
})

// Starts with (special characters are escaped)
const prefixedCodes = await repo.find({
  where: {
    code: { $startsWith: 'PRE_' }
    // Matches literal 'PRE_...', does NOT treat _ as wildcard
  }
})

// Ends with (special characters are escaped)
const pdfFiles = await repo.find({
  where: {
    filename: { $endsWith: '.pdf' }
  }
})
```

### Operator Null {#null-operators}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Periksa apakah nilai adalah NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Periksa apakah nilai bukan NULL |

```typescript
// Find records with NULL value
const unverified = await repo.find({
  where: {
    verifiedAt: { $isNull: true }
  }
})

// Find records with non-NULL value
const verified = await repo.find({
  where: {
    verifiedAt: { $isNotNull: true }
  }
})

// Alternative: $isNull: false is equivalent to $isNotNull: true
const alsoVerified = await repo.find({
  where: {
    verifiedAt: { $isNull: false }
  }
})

// Direct null comparison (simple equality)
const nullMiddleName = await repo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

### Operator Rentang {#range-operator}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | Nilai berada di dalam rentang (inklusif) |

```typescript
// Price range
const affordableProducts = await repo.find({
  where: {
    price: { $between: [10, 100] }
  }
})

// Date range
const thisMonthOrders = await repo.find({
  where: {
    createdAt: { $between: [startOfMonth, endOfMonth] }
  }
})

// ID range
const batchRecords = await repo.find({
  where: {
    id: { $between: [1000, 2000] }
  }
})
```

### Operator Logika {#logical-operators}

| Operator | Padanan SQL | Deskripsi |
|----------|---------------|-------------|
| `$or` | `OR` | Cocok jika salah satu kondisi bernilai benar |
| `$and` | `AND` | Cocok jika semua kondisi bernilai benar |

```typescript
// OR conditions
const priorityUsers = await repo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { isPremium: true }
    ]
  }
})

// AND conditions (explicit)
const qualifiedApplicants = await repo.find({
  where: {
    $and: [
      { age: { $gte: 18 } },
      { hasLicense: true },
      { experienceYears: { $gte: 2 } }
    ]
  }
})

// Nested logical operators
const complexQuery = await repo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { verifiedAt: { $isNotNull: true } }
        ]
      }
    ]
  }
})
```

## Menggabungkan Operator {#combining-operators}

### Beberapa Operator pada Field yang Sama {#multiple-operators-on-same-field}

Anda dapat menerapkan beberapa operator ke field yang sama:

```typescript
// Age range with explicit operators
const targetAudience = await repo.find({
  where: {
    age: { $gte: 25, $lte: 45 }
  }
})

// Exclude specific values from range
const filteredProducts = await repo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $nin: ['discontinued', 'draft'] }
  }
})
```

### Mencampur Kondisi Sederhana dan Operator {#mixing-simple-and-operator-conditions}

Kesetaraan sederhana dan operator dapat dicampur:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Kueri Bersarang yang Kompleks {#complex-nested-queries}

```typescript
const advancedSearch = await repo.find({
  where: {
    // Implicit AND between top-level conditions
    deletedAt: { $isNull: true },
    $or: [
      // Premium users
      { tier: 'premium' },
      // Or verified users created recently
      {
        $and: [
          { verifiedAt: { $isNotNull: true } },
          { createdAt: { $gte: thirtyDaysAgo } }
        ]
      },
      // Or admins
      { role: 'admin' }
    ]
  }
})
```

## Pengurutan {#sorting}

### Pengurutan Kolom Tunggal {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Pengurutan Multi-Kolom {#multi-column-sort}

```typescript
const sortedUsers = await repo.find({
  where: { status: 'active' },
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' },
    { column: 'createdAt', direction: 'desc' }
  ]
})
```

## Paginasi {#pagination}

### Limit dan Offset {#limit-and-offset}

```typescript
// First page
const page1 = await repo.find({
  where: { status: 'active' },
  orderBy: 'id',
  limit: 20,
  offset: 0
})

// Second page
const page2 = await repo.find({
  where: { status: 'active' },
  orderBy: 'id',
  limit: 20,
  offset: 20
})
```

### Dengan findAndCount {#with-findandcount}

Untuk UI paginasi yang memerlukan jumlah total:

```typescript
const { items, total } = await repo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})

const totalPages = Math.ceil(total / 10)
console.log(`Showing ${items.length} of ${total} results (${totalPages} pages)`)
```

## Pemilihan Kolom {#column-selection}

Pilih kolom tertentu untuk performa yang lebih baik:

```typescript
// Select only needed columns
const userEmails = await repo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns: Pick<User, 'id' | 'email' | 'name'>[]

// Combine with operators and sorting
const lightweightList = await repo.find({
  where: {
    role: { $in: ['user', 'member'] },
    deletedAt: { $isNull: true }
  },
  select: ['id', 'name', 'avatarUrl'],
  orderBy: 'name',
  limit: 100
})
```

## Metode dengan Dukungan Operator {#methods-with-operator-support}

### find() {#find}

Mengembalikan array entitas yang cocok:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Mengembalikan satu entitas atau null:

```typescript
const user = await repo.findOne({
  where: {
    email: { $like: 'admin%' },
    status: 'active'
  },
  orderBy: 'createdAt',
  orderDirection: 'desc'  // Gets the most recent match
})
```

### count() {#count}

Mengembalikan jumlah rekaman yang cocok:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Mengembalikan true jika ada rekaman yang cocok:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Mengembalikan item dan jumlah total (berguna untuk paginasi):

```typescript
const { items, total } = await repo.findAndCount({
  where: {
    category: { $in: ['electronics', 'books'] },
    price: { $lte: 100 }
  },
  orderBy: 'price',
  orderDirection: 'asc',
  limit: 20,
  offset: 0
})
```

## Kompatibilitas Database {#database-compatibility}

| Operator | PostgreSQL | MySQL | SQLite | MSSQL |
|----------|------------|-------|--------|-------|
| `$eq` | ✓ | ✓ | ✓ | ✓ |
| `$ne` | ✓ | ✓ | ✓ | ✓ |
| `$gt` | ✓ | ✓ | ✓ | ✓ |
| `$gte` | ✓ | ✓ | ✓ | ✓ |
| `$lt` | ✓ | ✓ | ✓ | ✓ |
| `$lte` | ✓ | ✓ | ✓ | ✓ |
| `$in` | ✓ | ✓ | ✓ | ✓ |
| `$nin` | ✓ | ✓ | ✓ | ✓ |
| `$like` | ✓ | ✓ | ✓ | ✓ |
| `$ilike` | ✓ | ✓ | ✓ | ✓ |
| `$contains` | ✓ | ✓ | ✓ | ✓ |
| `$startsWith` | ✓ | ✓ | ✓ | ✓ |
| `$endsWith` | ✓ | ✓ | ✓ | ✓ |
| `$between` | ✓ | ✓ | ✓ | ✓ |
| `$isNull` | ✓ | ✓ | ✓ | ✓ |
| `$isNotNull` | ✓ | ✓ | ✓ | ✓ |
| `$or` | ✓ | ✓ | ✓ | ✓ |
| `$and` | ✓ | ✓ | ✓ | ✓ |

:::info{title="Pencocokan case-insensitive yang portabel"}
Operator `$ilike` berfungsi di setiap dialek yang didukung: Kysera mengompilasinya menjadi
`LOWER(col) LIKE LOWER(?)` alih-alih mengandalkan `ILIKE` bawaan PostgreSQL.
Jika Anda secara khusus membutuhkan `ILIKE` bawaan (misalnya, untuk memanfaatkan indeks
trigram PostgreSQL), gunakan DAL atau Kysely mentah dan tulis kondisi tersebut
secara langsung.
:::

## Definisi Tipe {#type-definitions}

### WhereClause {#whereclause}

```typescript
type WhereClause<Entity> = {
  [K in keyof Entity]?: ConditionValue<Entity[K]>
} & {
  $or?: WhereClause<Entity>[]
  $and?: WhereClause<Entity>[]
}
```

### ConditionValue {#conditionvalue}

```typescript
type ConditionValue<T> =
  | T  // Direct value (equality shorthand)
  | ComparisonOperators<T>
  & ArrayOperators<T>
  & (T extends string ? StringOperators : object)
  & NullOperators
  & RangeOperator<T>
```

### Antarmuka Operator {#operator-interfaces}

```typescript
interface ComparisonOperators<T> {
  $eq?: T
  $ne?: T
  $gt?: T
  $gte?: T
  $lt?: T
  $lte?: T
}

interface ArrayOperators<T> {
  $in?: T[]
  $nin?: T[]
}

interface StringOperators {
  $like?: string
  $ilike?: string
  $contains?: string
  $startsWith?: string
  $endsWith?: string
}

interface NullOperators {
  $isNull?: boolean
  $isNotNull?: boolean
}

interface RangeOperator<T> {
  $between?: [T, T]
}
```

### FindResult {#findresult}

Tipe hasil dari `find()` — menyempit menjadi `Pick<Entity, Columns>[]` saat `select`
digunakan, atau `Entity[]` jika tidak:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Union dari semua nama operator yang valid, yang diturunkan dari konstanta `ALL_OPERATORS`
yang diekspor (`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS`, dan `LOGICAL_OPERATORS` juga diekspor):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Penanganan Error {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Dilempar saat operator yang tidak valid digunakan:

```typescript
import { InvalidOperatorError } from '@kysera/repository'

try {
  await repo.find({
    where: {
      status: { $regex: '.*active.*' }  // Invalid operator!
    }
  })
} catch (error) {
  if (error instanceof InvalidOperatorError) {
    console.log(error.operator)  // '$regex'
    console.log(error.field)     // 'status'
    console.log(error.message)   // 'Invalid operator "$regex" for field "status". Valid operators: $eq, $ne, ...'
  }
}
```

### InvalidOperatorValueError {#invalidoperatorvalueerror}

Dilempar saat operator yang valid menerima nilai yang tidak sesuai format:

- `$in` / `$nin` — nilai bukan berupa array
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — nilai bukan berupa string
- `$isNull` / `$isNotNull` — nilai bukan berupa boolean
- `$between` — nilai bukan berupa tuple dua elemen

```typescript
import { InvalidOperatorValueError } from '@kysera/repository'

try {
  await repo.find({
    where: {
      age: { $between: [18] }  // Malformed: needs [min, max]
    }
  })
} catch (error) {
  if (error instanceof InvalidOperatorValueError) {
    console.log(error.operator)  // '$between'
    console.log(error.field)     // 'age'
  }
}
```

Nilai yang tidak sesuai format sengaja langsung gagal: mengabaikan filter secara diam-diam (perilaku lama)
akan mengubah kesalahan ketik menjadi kueri tanpa filter yang mengembalikan seluruh
tabel — suatu risiko kebocoran data.

### Helper Validasi {#validation-helpers}

```typescript
import {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators
} from '@kysera/repository'

// Check if value is an operator object
isOperatorObject({ $eq: 5 })  // true
isOperatorObject('active')    // false

// Check if operator is valid
isValidOperator('$gte')       // true
isValidOperator('$regex')     // false

// Check if key is a logical operator
isLogicalOperator('$or')      // true
isLogicalOperator('$eq')      // false

// Check if where clause uses any operators
hasOperators({ status: 'active' })           // false
hasOperators({ status: { $eq: 'active' } })  // true

// Validate all operators in a where clause (throws on invalid)
validateOperators({ age: { $gte: 18, $invalid: 5 } })  // throws InvalidOperatorError
```

## Praktik Terbaik {#best-practices}

### 1. Gunakan Operator yang Type-Safe {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Utamakan Operator Spesifik Dibandingkan LIKE Mentah {#2-prefer-specific-operators-over-raw-like}

<!-- doc-snippet: skip -->
```typescript
// Good: Clear intent
const results = await repo.find({
  where: { email: { $endsWith: '@company.com' } }
})

// Less clear: Manual pattern
const results = await repo.find({
  where: { email: { $like: '%@company.com' } }
})
```

### 3. Gunakan Pemilihan Kolom untuk Performa {#3-use-column-selection-for-performance}

<!-- doc-snippet: skip -->
```typescript
// Good: Only fetch needed columns
const ids = await repo.find({
  where: { status: 'active' },
  select: ['id']
})

// Avoid: Fetching all columns when not needed
const users = await repo.find({
  where: { status: 'active' }
})
const ids = users.map(u => u.id)
```

### 4. Kombinasikan dengan Indeks {#4-combine-with-indexes}

Pastikan database Anda memiliki indeks yang sesuai untuk kolom yang digunakan pada operator:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Lihat Juga {#see-also}

- [Referensi API Repository](/id/docs/api/repository) - Dokumentasi repository lengkap
- [Panduan Paginasi](/id/docs/guides/pagination) - Pola paginasi
- [DAL vs Repository](/id/docs/guides/dal-vs-repository) - Kapan menggunakan masing-masing pola
