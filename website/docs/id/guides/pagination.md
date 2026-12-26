---
title: "Paginasi"
description: "Strategi dan implementasi paginasi"
slug: "/id/docs/guides/pagination"
locale: "id"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Paginasi {#pagination}

Mengimplementasikan paginasi yang efisien dengan Kysera.

## Offset Ringan (applyOffset) {#lightweight-offset-applyoffset}

Saat Anda tidak membutuhkan jumlah total, gunakan `applyOffset` untuk peningkatan performa ~50%:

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

**Fitur utama:**

- Tanpa kueri COUNT(\*)
- Batas: 1-100 (dibatasi otomatis; `applyOffset` menggunakan maksimum internal 100)
- Kompatibel dengan PostgreSQL, MySQL, SQLite, dan MSSQL

**Pemeriksaan batas:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Paginasi Offset {#offset-pagination}

Paginasi berbasis halaman tradisional dengan jumlah total.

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

### Pemeriksaan Batas {#bounds-checking}

Kysera secara otomatis memberlakukan batas aman untuk mencegah masalah performa:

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

**Penting:** Nomor halaman yang tinggi pada paginasi offset dapat melewati banyak baris dan menurunkan performa. Untuk dataset besar atau nomor halaman tinggi, gunakan paginasi cursor sebagai gantinya.

### Kapan Digunakan {#when-to-use}

- Membutuhkan nomor halaman (misalnya, "Halaman 3 dari 10")
- Dataset berukuran kecil hingga sedang
- Membutuhkan akses halaman acak
- Panel admin, daftar sederhana

### Kelebihan dan Kekurangan {#pros-and-cons}

| Kelebihan                | Kekurangan                           |
| ------------------------ | ------------------------------------ |
| Sederhana untuk diimplementasikan | O(n) pada halaman tinggi    |
| Nomor halaman            | Tidak konsisten saat data berubah    |
| Lompat ke halaman mana saja | Performa menurun                  |
| Batas bawaan             | Batas maks 10.000 baris per halaman  |

## Paginasi Cursor {#cursor-pagination}

Paginasi berbasis keyset yang efisien.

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

### Pemeriksaan Batas {#bounds-checking-1}

Paginasi cursor juga memberlakukan batas limit demi keamanan:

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

### Kapan Digunakan {#when-to-use-1}

- Dataset besar
- UI infinite scroll
- Data real-time (penyisipan/penghapusan yang sering)
- Respons API
- Aplikasi seluler
- Saat Anda membutuhkan performa yang konsisten pada ukuran dataset berapa pun

### Kelebihan dan Kekurangan {#pros-and-cons-1}

| Kelebihan                | Kekurangan                       |
| ------------------------ | -------------------------------- |
| O(log n) dengan indeks   | Tanpa nomor halaman              |
| Stabil saat data berubah | Hanya akses berurutan            |
| Performa konsisten       | Lebih kompleks                   |
| Tanpa batas halaman      | Membutuhkan urutan yang unik     |

## Paginasi Repositori {#repository-pagination}

Menggunakan metode repositori:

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

## Implementasi API {#api-implementation}

### REST API dengan Offset {#rest-api-with-offset}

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

### REST API dengan Cursor {#rest-api-with-cursor}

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

## Penyaringan Rentang Tanggal {#date-range-filtering}

Kombinasikan dengan paginasi untuk hasil yang difilter:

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

## Perilaku Spesifik Database {#database-specific-behavior}

### Database yang Didukung {#supported-databases}

Paginasi Kysera mendukung **PostgreSQL**, **MySQL**, **SQLite**, dan **MSSQL**. Dialek **tidak** dideteksi secara otomatis: `paginate` dan `paginateCursor` hanya membaca opsi `dialect` dan secara default menggunakan SQL `LIMIT/OFFSET` standar. Di MSSQL Anda **harus** meneruskan `dialect: 'mssql'` untuk mendapatkan SQL yang valid.

### Persyaratan dan Optimasi MSSQL {#mssql-requirements-and-optimizations}

MSSQL memiliki persyaratan dan optimasi khusus untuk paginasi:

#### Paginasi Offset {#offset-pagination-1}

MSSQL **mewajibkan** klausa `ORDER BY` saat menggunakan paginasi offset. Kysera menggunakan sintaks `OFFSET/FETCH NEXT` MSSQL:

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

#### Paginasi Cursor {#cursor-pagination-1}

Paginasi cursor MSSQL menggunakan klausa `TOP` untuk kueri yang efisien:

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

**Mengapa TOP 21 untuk limit 20?** Baris tambahan diambil untuk menentukan apakah masih ada halaman berikutnya (`hasNext`).

### Kondisi Cursor Multi-Kolom {#multi-column-cursor-conditions}

Cursor multi-kolom menghasilkan kondisi OR majemuk — bentuk SQL yang sama pada setiap dialek, terlepas dari arah kolom:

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

Dengan indeks multi-kolom yang cocok dengan `ORDER BY` Anda, kondisi majemuk ini tetap efisien pada kedalaman berapa pun.

### MySQL dan SQLite {#mysql-and-sqlite}

MySQL dan SQLite menggunakan sintaks `LIMIT/OFFSET` standar:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Keduanya mendukung paginasi cursor dengan klausa WHERE standar:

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

### Menentukan Dialek {#specifying-the-dialect}

Opsi `dialect` adalah hal yang mengontrol pembuatan SQL — `paginate` dan `paginateCursor` tidak pernah memeriksa instans Kysely Anda. Jika diabaikan, keduanya menghasilkan SQL `LIMIT/OFFSET` standar, yang berfungsi pada PostgreSQL, MySQL, dan SQLite. MSSQL merupakan pengecualian: Anda harus meneruskan `dialect: 'mssql'` secara eksplisit, atau SQL yang dihasilkan akan gagal di server:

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

Untuk menurunkan dialek saat runtime (misalnya dalam kode multi-database), gunakan `detectDialect` dari `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Optimasi Database {#database-optimization}

### Indeks untuk Paginasi Cursor {#indexes-for-cursor-pagination}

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

### Indeks Parsial {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Keamanan Cursor {#cursor-security}

Cegah manipulasi cursor dengan penandatanganan dan enkripsi.

### Mengapa Keamanan Cursor Penting {#why-cursor-security-matters}

Cursor adalah nilai berkode base64 yang dapat didekode dan dimodifikasi oleh klien. Tanpa perlindungan, pengguna jahat dapat:

- Memanipulasi nilai cursor untuk mengakses data yang tidak sah
- Melompat ke posisi sembarang dalam set hasil
- Melewati batas paginasi
- Mengakses data di luar cakupan izin mereka

### Penandatanganan HMAC (Direkomendasikan) {#hmac-signing-recommended}

Tandatangani cursor dengan HMAC untuk mendeteksi manipulasi:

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

**Cursor yang dimanipulasi akan melempar `BadRequestError`:**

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

### Enkripsi AES-256-GCM (Keamanan Maksimal) {#aes-256-gcm-encryption-maximum-security}

Enkripsi cursor untuk menyembunyikan isinya sepenuhnya:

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

**Manfaat enkripsi:**

- Cursor tidak dapat didekode oleh klien
- Menyembunyikan status paginasi sepenuhnya
- Mencegah kebocoran informasi
- Tetap mendeteksi manipulasi melalui tanda tangan HMAC

**Pertimbangan performa:**

| Metode          | Kecepatan | Keamanan | Ukuran Cursor |
| --------------- | --------- | -------- | ------------- |
| Tanpa keamanan  | Tercepat  | Tidak ada| Terkecil      |
| Tanda tangan HMAC| Cepat    | Tinggi   | +64 byte      |
| AES-256-GCM     | Baik      | Maksimal | +128 byte     |

### Implementasi API dengan Keamanan {#api-implementation-with-security}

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

### Manajemen Kunci Rahasia {#secret-key-management}

**Praktik terbaik:**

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

**Buat rahasia yang aman:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Tambahkan ke environment:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Pemilihan Algoritma {#algorithm-selection}

Pilih algoritma HMAC berdasarkan persyaratan keamanan:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migrasi dari Cursor Tanpa Tanda Tangan {#migration-from-unsigned-cursors}

Kedaluwarsakan cursor lama saat peralihan. Minta klien untuk memulai ulang paginasi dan simpan kunci rahasia di server. Tolak tanda tangan yang tidak valid. Mencoba ulang tanpa verifikasi akan membuang pemeriksaan integritas secara diam-diam.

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

## Praktik Terbaik {#best-practices}

### 1. Selalu Sertakan Tie-Breaker {#1-always-include-tie-breaker}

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

### 2. Batasi Ukuran Halaman Maksimum {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Gunakan Cursor untuk Dataset Besar {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Cache Jumlah Total {#4-cache-total-count}

Jumlah ini bersifat publik di dalam suatu tenant. Sertakan setiap batasan visibilitas dalam kunci cache, batasi ukuran cache untuk proses yang berjalan lama, dan invalidasi saat penulisan jika kesegaran data yang tepat sangat penting.

Untuk paginasi offset, kueri jumlah total bisa menjadi mahal:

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

### 5. Pertimbangkan Paginasi Tertunda {#5-consider-deferred-pagination}

Untuk kueri yang kompleks, ambil ID terlebih dahulu:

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
