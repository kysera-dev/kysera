---
title: "Sorgu Operatörleri"
description: "Tip güvenli, ifade gücü yüksek filtreleme için MongoDB tarzı sorgu operatörleri"
slug: "/tr/docs/api/repository/operators"
locale: "tr"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Sorgu Operatörleri {#query-operators}

Kysera Repository, tip güvenli ve ifade gücü yüksek filtreleme için MongoDB tarzı sorgu operatörleri sunar. Bu operatörler, tam TypeScript tip güvenliğini korurken karmaşık sorgular yazmanıza olanak tanır.

## Genel Bakış {#overview}

Ham SQL koşulları yazmak yerine sezgisel operatörler kullanabilirsiniz:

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

## FindOptions Arayüzü {#findoptions-interface}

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

## Desteklenen Operatörler {#supported-operators}

### Karşılaştırma Operatörleri {#comparison-operators}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$eq` | `=` | Eşittir (açık biçim) |
| `$ne` | `<>` veya `IS NOT` | Eşit değildir |
| `$gt` | `>` | Büyüktür |
| `$gte` | `>=` | Büyük veya eşittir |
| `$lt` | `<` | Küçüktür |
| `$lte` | `<=` | Küçük veya eşittir |

:::info{title="MongoDB NULL semantiği"}
`$ne` ve `$nin` operatörleri MongoDB semantiğini izler: sütunun `NULL` olduğu satırlar **eşleşir**.
Kysera, `$ne` operatörünü `(col <> ? OR col IS NULL)` ve `$nin` operatörünü
`(col NOT IN (...) OR col IS NULL)` şeklinde derler — düz SQL `<>` / `NOT IN` ifadeleri
NULL satırları sessizce eler. NULL değerleri de hariç tutmak için listeye `null` ekleyin (`$nin: [x, null]`) veya
`$isNotNull: true` ile birleştirin. Simetrik olarak `$in: [x, null]` NULL satırlarla eşleşir
ve `$ne: null` ifadesi `IS NOT NULL` olarak derlenir.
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

### Dizi Operatörleri {#array-operators}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$in` | `IN (...)` | Değer dizi içindedir |
| `$nin` | `NOT IN (...)` | Değer dizi içinde değildir |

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

### Metin Operatörleri {#string-operators}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$like` | `LIKE` | SQL LIKE deseni (joker karakterler için `%` kullanın) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | Büyük/küçük harfe duyarsız LIKE (tüm diyalektler) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Alt dizeyi içerir (otomatik kaçışlı) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Değerle başlar (otomatik kaçışlı) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Değerle biter (otomatik kaçışlı) |

**LIKE Kaçış İşlemi:**

`$contains`, `$startsWith` ve `$endsWith` operatörleri, sağlanan değerdeki özel LIKE karakterlerini (`%`, `_`, `\`) otomatik olarak kaçışlar. Bu, kullanıcı girdisinin joker karakter deseni olarak yorumlanmasını önler. Oluşturulan SQL bir `ESCAPE '\'` yan tümcesi kullanır.

Örneğin `{ title: { $contains: '100%' } }`, `%` karakterini joker olarak ele almak yerine birebir `100%` metniyle eşleşir.

`$like` ve `$ilike` operatörleri özel karakterleri kaçışla**maz**; bu sayede `%` ve `_` karakterlerini kasıtlı olarak joker karakter biçiminde kullanabilirsiniz.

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

### Null Operatörleri {#null-operators}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Değerin NULL olup olmadığını kontrol eder |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Değerin NULL olmadığını kontrol eder |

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

### Aralık Operatörü {#range-operator}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$between` | `>= AND <=` | Değer aralık içindedir (sınırlar dahil) |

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

### Mantıksal Operatörler {#logical-operators}

| Operatör | SQL Karşılığı | Açıklama |
|----------|---------------|----------|
| `$or` | `OR` | Koşullardan herhangi biri doğruysa eşleşir |
| `$and` | `AND` | Tüm koşullar doğruysa eşleşir |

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

## Operatörleri Birleştirme {#combining-operators}

### Aynı Alanda Birden Fazla Operatör {#multiple-operators-on-same-field}

Aynı alana birden fazla operatör uygulayabilirsiniz:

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

### Basit ve Operatörlü Koşulları Birleştirme {#mixing-simple-and-operator-conditions}

Basit eşitlik ve operatörler birlikte kullanılabilir:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Karmaşık İç İçe Sorgular {#complex-nested-queries}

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

## Sıralama {#sorting}

### Tek Sütunlu Sıralama {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Çok Sütunlu Sıralama {#multi-column-sort}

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

## Sayfalama {#pagination}

### Limit ve Offset {#limit-and-offset}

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

### findAndCount ile {#with-findandcount}

Toplam sayıya ihtiyaç duyan sayfalama arayüzleri için:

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

## Sütun Seçimi {#column-selection}

Daha iyi performans için belirli sütunları seçin:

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

## Operatör Desteğine Sahip Metotlar {#methods-with-operator-support}

### find() {#find}

Eşleşen varlıkların bir dizisini döndürür:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Tek bir varlık veya null döndürür:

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

Eşleşen kayıtların sayısını döndürür:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Eşleşen herhangi bir kayıt varsa true döndürür:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Hem öğeleri hem de toplam sayıyı döndürür (sayfalama için kullanışlıdır):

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

## Veritabanı Uyumluluğu {#database-compatibility}

| Operatör | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Taşınabilir büyük/küçük harf duyarsız eşleştirme"}
`$ilike` operatörü desteklenen tüm diyalektlerde çalışır: Kysera, PostgreSQL'in yerel
`ILIKE` operatörüne güvenmek yerine bunu `LOWER(col) LIKE LOWER(?)` olarak derler.
Özellikle yerel `ILIKE` kullanmanız gerekiyorsa (örneğin bir PostgreSQL trigram
indeksini kullanmak için), DAL katmanına veya ham Kysely'ye inip bu koşulu
kendiniz yazabilirsiniz.
:::

## Tip Tanımları {#type-definitions}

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

### Operatör Arayüzleri {#operator-interfaces}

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

`find()` metodunun sonuç tipi — `select` kullanıldığında `Pick<Entity, Columns>[]`,
aksi durumda `Entity[]` olarak daraltılır:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Dışa aktarılan `ALL_OPERATORS` sabitinden türetilen tüm geçerli operatör adlarının birleşimi
(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` ve `LOGICAL_OPERATORS` da dışa aktarılır):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Hata Yönetimi {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Geçersiz bir operatör kullanıldığında fırlatılır:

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

Geçerli bir operatör hatalı biçimlendirilmiş bir değer aldığında fırlatılır:

- `$in` / `$nin` — değer bir dizi değildir
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — değer bir metin değildir
- `$isNull` / `$isNotNull` — değer bir boolean değildir
- `$between` — değer iki elemanlı bir tuple değildir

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

Hatalı biçimlendirilmiş değerler tasarım gereği açıkça hata fırlatır: filtreyi sessizce düşürmek
(eski davranış), bir yazım hatasını tüm tabloyu döndüren filtresiz bir sorguya
dönüştürebilirdi — bu da bir veri sızıntısı riskidir.

### Doğrulama Yardımcıları {#validation-helpers}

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

## En İyi Uygulamalar {#best-practices}

### 1. Tip Güvenli Operatörler Kullanın {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Ham LIKE Yerine Özel Operatörleri Tercih Edin {#2-prefer-specific-operators-over-raw-like}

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

### 3. Performans İçin Sütun Seçimi Kullanın {#3-use-column-selection-for-performance}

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

### 4. İndekslerle Birlikte Kullanın {#4-combine-with-indexes}

Veritabanınızda operatörlerde kullanılan sütunlar için uygun indekslere sahip olduğunuzdan emin olun:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Ayrıca Bakınız {#see-also}

- [Repository API Referansı](/tr/docs/api/repository) - Eksiksiz repository dokümantasyonu
- [Sayfalama Rehberi](/tr/docs/guides/pagination) - Sayfalama kalıpları
- [DAL ve Repository Karşılaştırması](/tr/docs/guides/dal-vs-repository) - Her kalıbın ne zaman kullanılacağı
