---
title: "Paginasi"
description: "Referensi API utilitas paginasi"
slug: "/id/docs/api/core/pagination"
locale: "id"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginasi {#pagination}

Utilitas paginasi berbasis offset dan berbasis kursor.

## paginate {#paginate}

Paginasi berbasis offset untuk kueri.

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

### Strategi Penghitungan {#count-strategies}

Pada tabel berukuran besar, `COUNT(*)` di balik `total` bisa memakan biaya lebih besar daripada pengambilan
halamannya sendiri. Opsi `count` memilih strateginya:

| Mode | Perilaku |
| --- | --- |
| `'exact'` (default) | Menjalankan `COUNT(*)`. Perilaku lama yang tidak berubah. |
| `'none'` | Melewati penghitungan sepenuhnya. `total`/`totalPages` dihilangkan; `hasNext` diperoleh dengan mengambil `limit + 1` baris. |
| `'estimated'` | Khusus PostgreSQL: membaca statistik planner (`pg_class.reltuples`) untuk tabel dasar kueri alih-alih menghitung. Kembali ke `'exact'` pada dialek lain, untuk FROM yang bukan tabel tunggal, untuk tabel yang belum pernah dianalisis (`reltuples = -1`), atau jika kueri estimasi gagal. `hasNext` tetap berasal dari pemeriksaan `limit + 1`. |

Ketika `count` diberikan, strategi yang benar-benar menghasilkan hasil dilaporkan
sebagai `pagination.countMode` (permintaan `'estimated'` yang gagal dan kembali ke metode standar
melaporkan `'exact'`).

:::caution{title="Hitungan estimasi adalah statistik seluruh tabel"}
`'estimated'` mencerminkan jumlah baris tabel dasar sebagaimana terakhir kali terlihat oleh
ANALYZE/autovacuum — nilai ini mengabaikan klausa `WHERE`/`JOIN` Anda dan bisa saja kedaluwarsa.
Gunakan untuk petunjuk UI ("~12.400 hasil"), jangan pernah untuk logika yang sensitif terhadap
ketepatan. Perhatikan bahwa statistik berlaku untuk seluruh tabel, sehingga di bawah row-level security
estimasi tidak dibatasi pada baris yang dapat dilihat oleh pemanggil.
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

### Contoh {#example}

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

Paginasi berbasis kursor untuk penanganan dataset besar secara efisien.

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

:::tip{title="Keamanan Kursor"}
Opsi `security` mengaktifkan penandatanganan HMAC dan/atau enkripsi AES-256-GCM untuk kursor guna mencegah manipulasi. Lihat [bagian Keamanan Kursor di @kysera/core](/id/docs/api/core#cursor-security) untuk detailnya.
:::

### Contoh {#example-1}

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

### Hasil {#result}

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

## Format Kursor {#cursor-format}

Kursor dikodekan dalam base64:

- **Kolom tunggal:** `base64(column):base64(value)`
- **Multi-kolom:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Perbandingan Performa {#performance-comparison}

| Metode | Kompleksitas Waktu | Kasus Penggunaan |
| ------ | ------------------- | ----------------------------------- |
| Offset | O(n) pada halaman tinggi | Dataset kecil, nomor halaman diperlukan |
| Kursor | O(log n) dengan indeks | Dataset besar, infinite scroll |

### Kapan Menggunakan Offset {#when-to-use-offset}

- Memerlukan nomor halaman (misalnya, "Halaman 3 dari 10")
- Dataset kecil hingga menengah (< 10.000 baris)
- Diperlukan akses halaman secara acak

### Kapan Menggunakan Kursor {#when-to-use-cursor}

- Dataset besar (> 10.000 baris)
- UI infinite scroll
- Data real-time (penyisipan/penghapusan selama paginasi)
- Hanya akses berurutan

## Optimasi Database {#database-optimizations}

### Kondisi Kursor Multi-Kolom {#multi-column-cursor-conditions}

Kursor multi-kolom menghasilkan kondisi perbandingan majemuk — bentuk yang sama di setiap dialek:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Setiap kolom ORDER BY menambahkan satu cabang OR: perbandingan ketat pada kolom saat ini, kesetaraan pada semua kolom sebelumnya. Indeks komposit yang cocok (di bawah) menjaga pencarian ini tetap cepat.

### Pengindeksan {#indexing}

Buat indeks komposit untuk paginasi kursor:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Paginasi kursor yang disederhanakan yang menggunakan kolom `id` dalam urutan naik. Pembungkus praktis untuk `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Secara internal memanggil `paginateCursor` dengan `orderBy: [{ column: 'id', direction: 'asc' }]`. Tabel harus memiliki kolom `id`.

## Praktik Terbaik {#best-practices}

### 1. Selalu Sertakan Tie-Breaker {#1-always-include-tie-breaker}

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

### 2. Buat Indeks yang Sesuai {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Batasi Ukuran Halaman Maksimum {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Perilaku Spesifik Database {#database-specific-behavior}

### Database yang Didukung {#supported-databases}

Paginasi Kysera mendukung PostgreSQL, MySQL, SQLite, dan MSSQL. Dialek biasanya dideteksi secara otomatis tetapi dapat ditentukan secara eksplisit.

### Persyaratan Khusus MSSQL {#mssql-specific-requirements}

MSSQL memiliki persyaratan khusus untuk paginasi offset:

#### Paginasi Offset {#offset-pagination}

MSSQL memerlukan klausa `ORDER BY` saat menggunakan paginasi offset. Kysera menggunakan sintaks `OFFSET/FETCH NEXT`:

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

**Penting:** Jika Anda mencoba paginasi offset di MSSQL tanpa klausa `ORDER BY`, kueri akan gagal.

#### Paginasi Kursor {#cursor-pagination}

Paginasi kursor MSSQL menggunakan klausa `TOP` untuk kueri yang efisien:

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

PostgreSQL menggunakan sintaks `LIMIT` standar; kursor multi-kolom menghasilkan kondisi majemuk yang sama seperti pada dialek lain:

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

(Baris ekstra — `LIMIT 21` untuk `limit: 20` — diambil untuk menghitung `hasNext`, lalu dibuang.)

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

### Deteksi Otomatis vs Dialek Eksplisit {#auto-detection-vs-explicit-dialect}

Parameter dialek bersifat opsional. Kysera biasanya mendeteksi tipe database secara otomatis dari instans Kysely, tetapi Anda dapat menimpanya:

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
