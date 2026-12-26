---
title: "Sayfalama"
description: "Sayfalama yardımcı araçları API referansı"
slug: "/tr/docs/api/core/pagination"
locale: "tr"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Sayfalama {#pagination}

Offset tabanlı ve imleç (cursor) tabanlı sayfalama yardımcı araçları.

## paginate {#paginate}

Sorgular için offset tabanlı sayfalama.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Sayım stratejileri {#count-strategies}

Büyük tablolarda `total` değerinin arkasındaki `COUNT(*)` sorgusu, sayfanın kendisini
getirmekten daha maliyetli olabilir. `count` seçeneği kullanılacak stratejiyi belirler:

| Mod | Davranış |
| --- | --- |
| `'exact'` (varsayılan) | `COUNT(*)` çalıştırır. Değişmemiş klasik davranış. |
| `'none'` | Sayımı tamamen atlar. `total`/`totalPages` alanları dahil edilmez; `hasNext`, `limit + 1` satır çekilerek belirlenir. |
| `'estimated'` | Yalnızca PostgreSQL: sayım yapmak yerine sorgunun temel tablosu için planlayıcı istatistiklerini (`pg_class.reltuples`) okur. Diğer diyalektlerde, tek tablo olmayan FROM ifadelerinde, hiç analiz edilmemiş tablolarda (`reltuples = -1`) veya tahmin sorgusu başarısız olduğunda `'exact'` moduna geri döner. `hasNext` yine `limit + 1` yoklamasından elde edilir. |

`count` geçirildiğinde, sonucu gerçekte üreten strateji `pagination.countMode`
olarak raporlanır (geri dönüş yapan bir `'estimated'` isteği `'exact'` olarak raporlanır).

:::caution{title="Tahmini sayımlar tüm tablo istatistikleridir"}
`'estimated'`, temel tablonun ANALYZE/autovacuum tarafından en son görülen satır
sayısını yansıtır — `WHERE`/`JOIN` yan tümcelerinizi yoksayar ve güncel olmayabilir.
Bunu yalnızca arayüz ipuçları için ("~12.400 sonuç") kullanın, doğruluk açısından kritik
mantıklar için asla kullanmayın. İstatistiklerin tablo genelinde olduğunu unutmayın; bu nedenle
satır düzeyi güvenlik (row-level security) altında tahmin, çağıranın görebildiği satırlarla sınırlandırılmaz.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Örnek {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Büyük veri kümelerini verimli bir şekilde işlemek için imleç tabanlı sayfalama.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="İmleç Güvenliği"}
`security` seçeneği, kurcalamayı önlemek için imleçlerde HMAC imzalama ve/veya AES-256-GCM şifrelemeyi etkinleştirir. Ayrıntılar için [@kysera/core içindeki İmleç Güvenliği bölümüne](/tr/docs/api/core#cursor-security) bakın.
:::

### Örnek {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Sonuç {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## İmleç Formatı {#cursor-format}

İmleçler base64 ile kodlanır:

- **Tek sütun:** `base64(column):base64(value)`
- **Çok sütun:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Performans Karşılaştırması {#performance-comparison}

| Yöntem | Zaman Karmaşıklığı  | Kullanım Alanı                              |
| ------ | ------------------- | ------------------------------------------- |
| Offset | Yüksek sayfalarda O(n) | Küçük veri kümeleri, sayfa numaraları gerektiğinde |
| İmleç  | İndeksle O(log n)   | Büyük veri kümeleri, sonsuz kaydırma (infinite scroll) |

### Offset Ne Zaman Kullanılmalı {#when-to-use-offset}

- Sayfa numaraları gerektiğinde (ör. "Sayfa 3 / 10")
- Küçük ve orta ölçekli veri kümelerinde (< 10.000 satır)
- Rastgele sayfa erişimi gerektiğinde

### İmleç Ne Zaman Kullanılmalı {#when-to-use-cursor}

- Büyük veri kümelerinde (> 10.000 satır)
- Sonsuz kaydırma (infinite scroll) arayüzlerinde
- Gerçek zamanlı verilerde (sayfalama sırasında ekleme/silme işlemleri)
- Yalnızca sıralı erişim gerektiğinde

## Veritabanı Optimizasyonları {#database-optimizations}

### Çok Sütunlu İmleç Koşulları {#multi-column-cursor-conditions}

Çok sütunlu imleçler her diyalektte aynı biçimde bileşik karşılaştırma koşulları üretir:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Her ORDER BY sütunu bir OR dalı ekler: geçerli sütunda kesin karşılaştırma, önceki tüm sütunlarda eşitlik. Eşleşen bir bileşik indeks (aşağıda) bu aramaları hızlı tutar.

### İndeksleme {#indexing}

İmleç sayfalama için bileşik indeksler oluşturun:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

`id` sütununu artan sırada kullanan basitleştirilmiş imleç sayfalama. `paginateCursor` etrafında kullanışlı bir sarmalayıcıdır.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Dahili olarak `orderBy: [{ column: 'id', direction: 'asc' }]` ile `paginateCursor` fonksiyonunu çağırır. Tablonun bir `id` sütununa sahip olması gerekir.

## En İyi Uygulamalar {#best-practices}

### 1. Her Zaman Bir Eşitlik Bozucu Ekleyin {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Uygun İndeksler Oluşturun {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Maksimum Sayfa Boyutunu Sınırlayın {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Veritabanına Özgü Davranış {#database-specific-behavior}

### Desteklenen Veritabanları {#supported-databases}

Kysera sayfalama; PostgreSQL, MySQL, SQLite ve MSSQL veritabanlarını destekler. Diyalekt genellikle otomatik algılanır ancak açıkça da belirtilebilir.

### MSSQL'e Özgü Gereksinimler {#mssql-specific-requirements}

MSSQL, offset sayfalama için özel gereksinimlere sahiptir:

#### Offset Sayfalama {#offset-pagination}

MSSQL, offset sayfalama kullanırken bir `ORDER BY` yan tümcesi gerektirir. Kysera `OFFSET/FETCH NEXT` sözdizimini kullanır:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Önemli:** MSSQL üzerinde `ORDER BY` yan tümcesi olmadan offset sayfalama yapmaya çalışırsanız sorgu başarısız olur.

#### İmleç Sayfalama {#cursor-pagination}

MSSQL imleç sayfalama, verimli sorgular için `TOP` yan tümcesini kullanır:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL standart `LIMIT` sözdizimini kullanır; çok sütunlu imleçler diğer diyalektlerle aynı bileşik koşulları üretir:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(Ekstra satır — `limit: 20` için `LIMIT 21` — `hasNext` değerini hesaplamak üzere çekilir, ardından atılır.)

### MySQL ve SQLite {#mysql-and-sqlite}

MySQL ve SQLite standart `LIMIT/OFFSET` sözdizimini kullanır:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Otomatik Algılama ve Açıkça Belirtilen Diyalekt {#auto-detection-vs-explicit-dialect}

Diyalekt parametresi isteğe bağlıdır. Kysera genellikle veritabanı türünü Kysely örneğinden otomatik algılar, ancak bunu geçersiz kılabilirsiniz:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
