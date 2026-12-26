---
title: "Sayfalama"
description: "Sayfalama stratejileri ve uygulaması"
slug: "/tr/docs/guides/pagination"
locale: "tr"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Sayfalama {#pagination}

Kysera ile verimli sayfalama uygulaması.

## Hafif Offset (applyOffset) {#lightweight-offset-applyoffset}

Toplam kayıt sayısına ihtiyaç duymadığınızda, ~%50 performans artışı için `applyOffset` kullanın:

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**Temel özellikler:**

- `COUNT(\*)` sorgusu yoktur
- Limit: 1-100 (otomatik sınırlı; `applyOffset` dahili olarak en fazla 100 sınırını kullanır)
- PostgreSQL, MySQL, SQLite ve MSSQL ile uyumludur

**Sınır kontrolü:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Offset Sayfalama {#offset-pagination}

Toplam kayıt sayısıyla geleneksel sayfa tabanlı sayfalama.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### Sınır Kontrolü {#bounds-checking}

Kysera, performans sorunlarını önlemek için güvenli sınırları otomatik olarak uygular:

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**Önemli:** Offset sayfalama ile yüksek sayfa numaraları çok sayıda satırı atlayabilir ve performansı düşürebilir. Büyük veri kümeleri veya yüksek sayfa numaraları için bunun yerine cursor sayfalama kullanın.

### Ne Zaman Kullanılmalı {#when-to-use}

- Sayfa numaralarına ihtiyaç duyulduğunda (ör. "Sayfa 3 / 10")
- Küçük ve orta ölçekli veri kümelerinde
- Rastgele sayfa erişimi gerektiğinde
- Yönetim panelleri ve basit listelerde

### Artıları ve Eksileri {#pros-and-cons}

| Artıları                        | Eksileri                                |
| ------------------------------- | --------------------------------------- |
| Uygulaması basittir             | Yüksek sayfalarda O(n) karmaşıklığı     |
| Sayfa numaraları sunar          | Veri değişikliklerinde tutarsızlaşır    |
| Herhangi bir sayfaya atlanabilir | Performans düşer                       |
| Yerleşik sınır kontrolleri      | Sayfa başına en fazla 10.000 satır sınırı |

## Cursor Sayfalama {#cursor-pagination}

Verimli anahtar kümesi (keyset) tabanlı sayfalama.

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Sınır Kontrolü {#bounds-checking-1}

Cursor sayfalama da güvenlik amacıyla limit sınırlarını uygular:

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### Ne Zaman Kullanılmalı {#when-to-use-1}

- Büyük veri kümelerinde
- Sonsuz kaydırma (infinite scroll) arayüzlerinde
- Gerçek zamanlı verilerde (sık ekleme/silme işlemleri)
- API yanıtlarında
- Mobil uygulamalarda
- Her veri kümesi boyutunda tutarlı performans gerektiğinde

### Artıları ve Eksileri {#pros-and-cons-1}

| Artıları                         | Eksileri                         |
| -------------------------------- | -------------------------------- |
| İndeksle O(log n) karmaşıklığı   | Sayfa numarası yoktur            |
| Veri değişikliklerinde kararlıdır | Yalnızca sıralı erişim sağlar   |
| Tutarlı performans               | Daha karmaşıktır                 |
| Sayfa sınırı yoktur              | Benzersiz sıralama gerektirir    |

## Repository Sayfalaması {#repository-pagination}

Repository metotlarını kullanma:

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## API Uygulaması {#api-implementation}

### Offset ile REST API {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### Cursor ile REST API {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## Tarih Aralığı Filtreleme {#date-range-filtering}

Filtrelenmiş sonuçlar için sayfalama ile birleştirin:

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## Veritabanına Özgü Davranış {#database-specific-behavior}

### Desteklenen Veritabanları {#supported-databases}

Kysera sayfalaması **PostgreSQL**, **MySQL**, **SQLite** ve **MSSQL**'i destekler. Diyalekt otomatik olarak algılanmaz (**not** auto-detected): `paginate` ve `paginateCursor` yalnızca `dialect` seçeneğini okur ve varsayılan olarak standart `LIMIT/OFFSET` SQL üretir. MSSQL üzerinde geçerli SQL elde etmek için `dialect: 'mssql'` değerini **mutlaka** belirtmelisiniz.

### MSSQL Gereksinimleri ve Optimizasyonları {#mssql-requirements-and-optimizations}

MSSQL'de sayfalama için belirli gereksinimler ve optimizasyonlar bulunur:

#### Offset Sayfalama {#offset-pagination-1}

MSSQL, offset sayfalama kullanırken bir `ORDER BY` yan tümcesi **gerektirir**. Kysera, MSSQL'in `OFFSET/FETCH NEXT` sözdizimini kullanır:

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### Cursor Sayfalama {#cursor-pagination-1}

MSSQL cursor sayfalaması, verimli sorgular için `TOP` yan tümcesini kullanır:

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

**Neden limit 20 için TOP 21?** Fazladan satır, bir sonraki sayfanın (`hasNext`) olup olmadığını belirlemek için getirilir.

### Çok Sütunlu Cursor Koşulları {#multi-column-cursor-conditions}

Çok sütunlu cursor'lar bileşik OR koşulları üretir — sütun yönlerinden bağımsız olarak her diyalektte aynı SQL yapısını oluşturur:

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

ORDER BY ile eşleşen çok sütunlu bir indeksle, bu bileşik koşullar her derinlikte verimli kalır.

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

Her ikisi de standart WHERE yan tümceleriyle cursor sayfalamayı destekler:

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### Diyalekt Belirtme {#specifying-the-dialect}

SQL üretimini kontrol eden şey `dialect` seçeneğidir — `paginate` ve `paginateCursor` hiçbir zaman Kysely örneğinizi incelemez. Belirtilmediğinde PostgreSQL, MySQL ve SQLite üzerinde çalışan standart `LIMIT/OFFSET` SQL üretirler. MSSQL bir istisnadır: `dialect: 'mssql'` seçeneğini açıkça geçmelisiniz, aksi halde üretilen SQL sunucuda başarısız olur:

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

Çalışma zamanında diyalekti türetmek için (ör. çoklu veritabanı kodlarında) `@kysera/core` içindeki `detectDialect` fonksiyonunu kullanın:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Veritabanı Optimizasyonu {#database-optimization}

### Cursor Sayfalama için İndeksler {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### Kısmi İndeksler {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Cursor Güvenliği {#cursor-security}

İmzalama ve şifreleme ile cursor kurcalanmasını önleyin.

### Cursor Güvenliği Neden Önemlidir {#why-cursor-security-matters}

Cursor'lar, istemciler tarafından kodu çözülebilen ve değiştirilebilen base64 kodlu değerlerdir. Koruma olmadan kötü niyetli kullanıcılar şunları yapabilir:

- Yetkisiz verilere erişmek için cursor değerlerini kurcalamak
- Sonuç kümelerinde rastgele konumlara atlamak
- Sayfalama sınırlarını aşmak
- İzin kapsamları dışındaki verilere erişmek

### HMAC İmzalama (Önerilen) {#hmac-signing-recommended}

Kurcalamayı tespit etmek için cursor'ları HMAC ile imzalayın:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**Kurcalanmış cursor'lar `BadRequestError` fırlatır:**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### AES-256-GCM Şifreleme (Maksimum Güvenlik) {#aes-256-gcm-encryption-maximum-security}

İçeriklerini tamamen gizlemek için cursor'ları şifreleyin:

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**Şifrelemenin faydaları:**

- Cursor'ların kodu istemciler tarafından çözülemez
- Sayfalama durumunu tamamen gizler
- Bilgi sızıntısını önler
- HMAC imzası aracılığıyla kurcalamayı yine de tespit eder

**Performans değerlendirmeleri:**

| Yöntem          | Hız      | Güvenlik | Cursor Boyutu |
| --------------- | -------- | -------- | ------------- |
| Güvenlik yok    | En hızlı | Yok      | En küçük      |
| HMAC imzalama   | Hızlı    | Yüksek   | +64 bayt      |
| AES-256-GCM     | İyi      | Maksimum | +128 bayt     |

### Güvenlikli API Uygulaması {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### Gizli Anahtar Yönetimi {#secret-key-management}

**En iyi uygulamalar:**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**Güvenli gizli anahtarlar oluşturun:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Ortam değişkenlerine ekleyin:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Algoritma Seçimi {#algorithm-selection}

Güvenlik gereksinimlerinize göre HMAC algoritmasını seçin:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### İmzasız Cursor'lardan Geçiş {#migration-from-unsigned-cursors}

Geçiş anında eski cursor'ların süresini sonlandırın. İstemcilerden sayfalamayı yeniden başlatmalarını isteyin ve gizli anahtarı sunucuda tutun. Geçersiz bir imzayı reddedin. Doğrulama olmadan yeniden denemek, bütünlük kontrolünü sessizce devre dışı bırakacaktır.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## En İyi Uygulamalar {#best-practices}

### 1. Her Zaman Bir Eşitlik Bozucu (Tie-Breaker) Ekleyin {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Maksimum Sayfa Boyutunu Sınırlayın {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Büyük Veri Kümeleri için Cursor Kullanın {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Toplam Sayıyı Önbelleğe Alın {#4-cache-total-count}

Bu sayı bir kiracı (tenant) içinde herkese açıktır. Her görünürlük kısıtını önbellek anahtarına dahil edin, uzun ömürlü süreçler için önbelleği sınırlandırın ve tam güncelliğin önemli olduğu durumlarda yazma işlemlerinde önbelleği geçersiz kılın.

Offset sayfalama için toplam sayı sorgusu maliyetli olabilir:

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. Ertelenmiş Sayfalamayı Değerlendirin {#5-consider-deferred-pagination}

Karmaşık sorgular için önce ID'leri getirin:

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
