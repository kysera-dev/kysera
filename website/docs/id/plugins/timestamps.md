---
title: "Stempel Waktu"
description: "Plugin pengelolaan stempel waktu otomatis untuk Kysera"
slug: "/id/docs/plugins/timestamps"
locale: "id"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin Stempel Waktu {#timestamps-plugin}

Kelola stempel waktu `created_at` dan `updated_at` secara otomatis pada entitas Anda. Ini adalah **plugin tingkat repositori**: plugin ini bekerja dengan membungkus metode tulis repositori melalui `extendRepository()` dan tidak memiliki interceptor kueri — penulisan yang dilakukan langsung pada executor atau melalui kueri DAL **tidak** diberi stempel waktu.

## Instalasi {#installation}

```bash
npm install @kysera/timestamps
```

## Penggunaan Dasar {#basic-usage}

### Dengan Pola Repositori {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Penulisan Executor dan DAL TIDAK Diberi Stempel Waktu {#executor-and-dal-writes-are-not-timestamped}

Plugin ini tidak memiliki hook `interceptQuery` — plugin hanya memperluas repositori. Operasi insert yang dijalankan langsung pada executor (atau dari kueri DAL) akan diteruskan tanpa perubahan:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Arahkan penulisan melalui repositori untuk mendapatkan stempel waktu otomatis:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Untuk penulisan executor/DAL, atur kolomnya sendiri atau andalkan nilai bawaan basis data (`DEFAULT CURRENT_TIMESTAMP`).

## Konfigurasi {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Dukungan Kolom Primary Key {#primary-key-column-support}

Semua metode yang menggunakan pemfilteran berbasis ID mengikuti opsi konfigurasi `primaryKeyColumn`:

| Metode            | Menggunakan `primaryKeyColumn`? | Catatan                                                   |
| ----------------- | ------------------------------- | --------------------------------------------------------- |
| `create()`        | N/A                             | Tidak ada pemfilteran berbasis ID                         |
| `update()`        | N/A                             | Tidak ada pemfilteran berbasis ID                         |
| `touch(id)`       | ✅ Ya                           | Menggunakan primary key yang dikonfigurasi                |
| `updateMany(ids)` | ✅ Ya                           | Menggunakan primary key yang dikonfigurasi                |
| `touchMany(ids)`  | ✅ Ya                           | Menggunakan primary key yang dikonfigurasi                |
| `createMany()`    | ✅ Di MySQL/MSSQL               | Fallback mengambil baris yang disisipkan dengan primary key |

:::tip{title="Primary Key UUID"}
Untuk tabel dengan UUID atau primary key kustom, konfigurasikan `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Contoh Konfigurasi {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Metode yang Ditambahkan {#added-methods}

Selain metode di bawah ini, plugin ini secara transparan membungkus metode `create()`, `update()`, `bulkCreate()`, dan `bulkUpdate()` milik repositori dasar (jika tersedia), sehingga penulisan satu baris maupun massal semuanya menerima injeksi stempel waktu yang sama — tanpa perlu pemanggilan terpisah.

### Kueri Rentang Tanggal {#date-range-queries}

| Metode                           | Deskripsi                                |
| -------------------------------- | ---------------------------------------- |
| `findCreatedAfter(date)`         | Rekaman yang dibuat setelah tanggal      |
| `findCreatedBefore(date)`        | Rekaman yang dibuat sebelum tanggal      |
| `findCreatedBetween(start, end)` | Rekaman yang dibuat dalam rentang        |
| `findUpdatedAfter(date)`         | Rekaman yang diperbarui setelah tanggal  |

### Rekaman Terbaru {#recent-records}

| Metode                        | Deskripsi                                        |
| ----------------------------- | ------------------------------------------------ |
| `findRecentlyCreated(limit?)` | Paling baru dibuat (bawaan: 10)                  |
| `findRecentlyUpdated(limit?)` | Paling baru diperbarui (bawaan: 10)              |

### Operasi Batch {#batch-operations}

| Metode                   | Deskripsi                                  | Mengembalikan |
| ------------------------ | ------------------------------------------ | ------------- |
| `createMany(inputs)`     | Buat dengan stempel waktu otomatis         | `T[]`         |
| `updateMany(ids, input)` | Perbarui dengan stempel waktu otomatis     | `T[]`         |
| `touchMany(ids)`         | Hanya perbarui stempel waktu               | `void`        |

### Utilitas {#utilities}

| Metode                              | Deskripsi                    | Mengembalikan                              |
| ----------------------------------- | ---------------------------- | ------------------------------------------ |
| `touch(id)`                         | Hanya perbarui updated_at    | `void`                                     |
| `createWithoutTimestamps(input)`    | Buat tanpa melalui plugin    | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Perbarui tanpa melalui plugin | `T`                                       |
| `getTimestampColumns()`             | Dapatkan nama kolom          | `{ createdAt: string; updatedAt: string }` |

## Contoh Penggunaan {#usage-examples}

### Rekaman Terbaru {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Kueri Rentang Tanggal {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (Pelacakan Aktivitas Terakhir) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Operasi Batch {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Melewati Stempel Waktu {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Kompatibilitas Basis Data {#database-compatibility}

Plugin stempel waktu menangani perbedaan spesifik basis data terkait cara rekaman dikembalikan setelah operasi INSERT:

### Dukungan Klausa RETURNING {#returning-clause-support}

| Basis Data | Dukungan RETURNING | Perilaku                                                               |
| ---------- | ------------------ | ---------------------------------------------------------------------- |
| PostgreSQL | ✅ Dukungan penuh  | Satu `INSERT ... RETURNING *`                                          |
| SQLite     | ✅ 3.35+           | Satu `INSERT ... RETURNING *`                                          |
| MySQL      | ❌ Tidak didukung  | Fallback insert-lalu-fetch per baris                                   |
| MSSQL      | ❌ Tidak digunakan | Fallback insert-lalu-fetch per baris (plugin tidak memakai klausa OUTPUT) |

### Cara Kerja Fallback {#how-the-fallback-works}

Pada dialek tanpa dukungan `RETURNING` (MySQL, MSSQL), `createMany()` beralih ke penyisipan baris **satu per satu** dan mengambil kembali setiap baris yang disisipkan berdasarkan primary key:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Implikasi performa:**
- MySQL/MSSQL: `createMany()` menjalankan 2 kueri per baris (insert + fetch) — 2N round trip untuk N baris
- PostgreSQL/SQLite: `createMany()` berupa satu bulk INSERT dengan `RETURNING`
- Pertimbangkan penggunaan nilai bawaan basis data untuk stempel waktu pada skenario MySQL/MSSQL berkapasitas tinggi

## Skema Basis Data {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Performa {#performance}

Plugin stempel waktu hanya menambahkan overhead minimal:

| Operasi                        | Overhead                                                   |
| ------------------------------ | ---------------------------------------------------------- |
| create                         | +0.1ms                                                     |
| update                         | +0.1ms                                                     |
| findRecentlyCreated            | +0.2ms                                                     |
| createMany (PostgreSQL/SQLite) | Satu bulk INSERT dengan RETURNING                          |
| createMany (MySQL/MSSQL)       | 2 kueri per baris (insert + fetch berdasarkan primary key) |

## Validasi Skema (Opsional) {#schema-validation-optional}

Konfigurasi plugin dapat divalidasi dengan Zod melalui subpath `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Paket utama `@kysera/timestamps` tetap berfungsi tanpa Zod terpasang. Impor dari `/schema` hanya jika Anda memerlukan validasi runtime.
:::

## Praktik Terbaik {#best-practices}

### 1. Indeks Kolom Stempel Waktu {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Gunakan untuk Pelacakan Aktivitas {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Gabungkan dengan Plugin Lain {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Lihat Juga {#see-also}

- [Referensi API @kysera/timestamps](/id/docs/api/timestamps)
- [Panduan Plugin Audit](/id/docs/plugins/audit)
