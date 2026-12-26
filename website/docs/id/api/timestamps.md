---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Referensi API plugin timestamp otomatis"
slug: "/id/docs/api/timestamps"
locale: "id"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin manajemen timestamp otomatis untuk Kysera - Kelola timestamp `created_at` dan `updated_at` secara otomatis pada entitas Anda.

## Instalasi {#installation}

```bash
npm install @kysera/timestamps
```

## Ikhtisar {#overview}

| Metrik                    | Nilai                                                                             |
| ------------------------- | --------------------------------------------------------------------------------- |
| **Ukuran Bundel**         | ~4 KB (minified)                                                                  |
| **Dependensi**            | @kysera/core                                                                      |
| **Peer Dependencies**     | @kysera/executor, kysely >=0.29.0, @kysera/repository (opsional), zod (opsional)  |

## Ekspor {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Membuat instance plugin timestamps.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Contoh Konfigurasi {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Metode Repositori {#repository-methods}

Ketika sebuah repositori diperluas oleh plugin timestamps, metode berikut akan ditambahkan:

### Antarmuka TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Kueri Rentang Tanggal {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Mencari record yang dibuat setelah tanggal tertentu.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parameter:**

- `date` - Objek Date atau string ISO

**Contoh:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Mencari record yang dibuat sebelum tanggal tertentu.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Contoh:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Mencari record yang dibuat dalam rentang tanggal tertentu.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Contoh:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Mencari record yang diperbarui setelah tanggal tertentu.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Contoh:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Record Terbaru {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Mendapatkan record yang paling baru dibuat.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parameter:**

- `limit` - Jumlah maksimum record (default: 10)

**Contoh:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Mendapatkan record yang paling baru diperbarui.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Contoh:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Operasi Batch {#batch-operations}

:::info{title="bulkCreate / bulkUpdate juga dibungkus"}
Ketika repositori dasar menyediakan `bulkCreate()` dan `bulkUpdate()`, plugin akan menimpanya juga — penulisan massal menerima timestamp yang sama seperti operasi baris tunggal, tanpa perlu pemanggilan tambahan.
:::

#### createMany {#createmany}

Membuat beberapa record dengan timestamp otomatis.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Contoh:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Memperbarui beberapa record dengan `updated_at` otomatis. Menggunakan `primaryKeyColumn` yang dikonfigurasi untuk klausa WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Mengembalikan:** Array dari record yang diperbarui.

**Contoh:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Memperbarui hanya timestamp untuk beberapa record. Menggunakan `primaryKeyColumn` yang dikonfigurasi untuk klausa WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Contoh:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Utilitas {#utilities}

#### touch {#touch}

Memperbarui hanya timestamp `updated_at` untuk sebuah record. Menggunakan `primaryKeyColumn` yang dikonfigurasi untuk klausa WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parameter:**

- `id` - Primary key dari record (numerik)

**Mengembalikan:** void (memperbarui record secara langsung)

**Contoh:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Membuat record tanpa pengaturan timestamp otomatis.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Contoh:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Memperbarui record tanpa mengubah `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Contoh:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Mendapatkan nama kolom yang dikonfigurasi.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Contoh:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Pengaturan Timestamp Otomatis {#automatic-timestamp-setting}

### Saat Pembuatan {#on-create}

Plugin secara otomatis mengatur `created_at` saat menyisipkan record:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Saat Pembaruan {#on-update}

Plugin secara otomatis mengatur `updated_at` saat memperbarui record:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Cara Kerja {#how-it-works}

Plugin ini **tidak memiliki query interceptor** — ia bekerja sepenuhnya melalui hook `extendRepository()`. Ketika repositori dibuat, plugin menimpa metode penulisannya sehingga timestamp disisipkan ke data input sebelum metode asli dijalankan:

- `create()`, `createMany()`, dan `bulkCreate()` mengatur `created_at` (dan `updated_at` ketika `setUpdatedAtOnInsert` bernilai true)
- `update()`, `updateMany()`, dan `bulkUpdate()` mengatur `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Karena plugin membungkus metode repositori alih-alih mencegat kueri, penulisan yang dilakukan langsung melalui executor atau DAL (`executor.insertInto(...)`, kueri Kysely mentah) **tidak** diberi timestamp — hanya metode repositori yang mendapatkannya.

## Penggunaan dengan Plugin Container {#usage-with-plugin-container}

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

## Skema Database {#database-schema}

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

## Tipe TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Tipe Skema Database {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Performa {#performance}

Plugin timestamps menambahkan overhead minimal:

| Operasi             | Overhead                                                                    |
| ------------------- | --------------------------------------------------------------------------- |
| create              | +0.1ms                                                                      |
| update              | +0.1ms                                                                      |
| findRecentlyCreated | +0.2ms                                                                      |
| createMany          | Satu bulk INSERT di PostgreSQL/SQLite; fallback per baris di MySQL/MSSQL    |

`createMany()` menjalankan satu `INSERT ... RETURNING` massal di PostgreSQL dan SQLite. MySQL dan MSSQL tidak mendukung `RETURNING`, sehingga ia beralih ke penyisipan baris demi baris dan mengambil setiap record kembali berdasarkan primary key — dua kueri per record, sehingga biayanya bertambah secara linear seiring jumlah data.

## Dukungan Kolom Primary Key {#primary-key-column-support}

Opsi `primaryKeyColumn` digunakan oleh semua metode berbasis ID:

| Metode            | Menghormati `primaryKeyColumn`? |
| ----------------- | ------------------------------- |
| `create()`        | N/A                             |
| `update()`        | N/A                             |
| `touch(id)`       | ✅ Ya                           |
| `updateMany(ids)` | ✅ Ya                           |
| `touchMany(ids)`  | ✅ Ya                           |
| `createMany()`    | ✅ Ya (untuk fallback MySQL)    |

## Praktik Terbaik {#best-practices}

### 1. Indeks Kolom Timestamp {#1-index-timestamp-columns}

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

### 4. Kecualikan Tabel Sistem {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Validasi Skema (Opsional) {#schema-validation-optional}

Plugin timestamps menyediakan skema Zod opsional untuk validasi konfigurasi. Ini berguna untuk alat CLI, penguraian file konfigurasi, dan validasi saat runtime.

:::info{title="Ekspor Terpisah"}
Skema diekspor dari `@kysera/timestamps/schema` untuk menjaga Zod sebagai dependensi opsional. Ekspor utama `@kysera/timestamps` tetap berfungsi tanpa Zod terinstal.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Skema Zod untuk memvalidasi konfigurasi `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Field Skema {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Inferensi Tipe {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Lihat Juga {#see-also}

- [Panduan Plugin Timestamps](/id/docs/plugins/timestamps)
- [@kysera/repository](/id/docs/api/repository)
- [@kysera/soft-delete](/id/docs/api/soft-delete)
