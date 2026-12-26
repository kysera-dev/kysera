---
title: "Penghapusan Lunak (Soft Delete)"
description: "Plugin soft delete untuk Kysera"
slug: "/id/docs/plugins/soft-delete"
locale: "id"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin Soft Delete {#soft-delete-plugin}

Tandai rekaman sebagai terhapus tanpa menghapusnya secara permanen dari basis data. Pemfilteran soft-delete bekerja secara otomatis pada pola **Repository** maupun **DAL** melalui lapisan terpadu `@kysera/executor`.

## Instalasi {#installation}

```bash
npm install @kysera/soft-delete
```

## Panduan Cepat {#quick-start}

### Pola Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Pola DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Konfigurasi {#configuration}

Semua opsi bersifat opsional dengan nilai bawaan yang wajar:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Contoh Konfigurasi {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Ekstensi Repository {#repository-extensions}

Plugin ini menambahkan metode berikut ke repository yang dibuat dengan `@kysera/repository`:

### Operasi Rekaman Tunggal {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Metode                | Deskripsi                                | Nilai Kembali            | Melempar Error                          |
| --------------------- | ---------------------------------------- | ------------------------ | --------------------------------------- |
| `softDelete(id)`      | Mengatur deleted_at ke waktu saat ini (timestamp yang dibuat klien dan diformat sesuai dialek — bukan `CURRENT_TIMESTAMP` SQL) | Rekaman yang di-soft-delete | `NotFoundError` jika rekaman tidak ada |
| `restore(id)`         | Mengatur deleted_at menjadi NULL         | Rekaman yang dipulihkan  | `NotFoundError` jika tidak ditemukan, `RecordNotDeletedError` jika belum dihapus |
| `hardDelete(id)`      | Menghapus rekaman secara permanen (DELETE nyata) | void             | N/A                                     |
| `findWithDeleted(id)` | Mencari berdasarkan ID termasuk yang di-soft-delete | Rekaman atau null | N/A                                     |

### Operasi Batch {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Metode                | Deskripsi                             | Nilai Kembali                     | Melempar Error                                           |
| --------------------- | ------------------------------------- | --------------------------------- | -------------------------------------------------------- |
| `softDeleteMany(ids)` | Melakukan soft delete pada banyak rekaman | Array rekaman yang di-soft-delete | Memberi peringatan jika ada rekaman yang tidak ditemukan (mengembalikan hasil parsial) |
| `restoreMany(ids)`    | Memulihkan banyak rekaman             | Array rekaman yang dipulihkan     | N/A                                                      |
| `hardDeleteMany(ids)` | Menghapus banyak rekaman secara permanen | void                           | N/A                                                      |

### Metode Kueri {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Metode                 | Deskripsi                                              | Nilai Kembali                  |
| ---------------------- | ------------------------------------------------------ | ------------------------------ |
| `findAll()`            | Hanya mengembalikan rekaman aktif (pemfilteran otomatis) | Array rekaman yang tidak dihapus |
| `findById(id)`         | Hanya mengembalikan jika tidak dihapus (pemfilteran otomatis) | Rekaman atau null         |
| `findAllWithDeleted()` | Mengembalikan semua rekaman termasuk yang di-soft-delete | Array semua rekaman          |
| `findDeleted()`        | Hanya mengembalikan rekaman yang di-soft-delete        | Array rekaman yang dihapus     |

## Pemfilteran Kueri Otomatis {#automatic-query-filtering}

Kueri SELECT secara otomatis mengecualikan rekaman yang di-soft-delete pada pola Repository maupun DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Cara Kerja {#how-it-works}

Plugin ini menggunakan intersepsi kueri dari `@kysera/executor`:

1. `createORM` atau `createExecutor` membungkus Kysely dengan executor yang sadar-plugin
2. Executor mencegat pemanggilan `.selectFrom()`, `.updateTable()`, dan `.deleteFrom()` menggunakan Proxy
3. Saat kueri dibangun, `interceptQuery()` dipanggil untuk setiap plugin
4. Plugin soft-delete menambahkan `WHERE deleted_at IS NULL` ke query builder — memfilter hasil SELECT dan mempersempit cakupan baris untuk UPDATE/DELETE
5. Kueri yang telah difilter kemudian dieksekusi

**Ini bekerja secara otomatis pada pola Repository maupun DAL.**

Referensi beralias ditangani dengan benar: untuk `selectFrom('users as u')`
plugin menerima nama dasar `users` (sehingga daftar izin `tables`/`excludeTables`
tetap cocok) dan mengkualifikasikan filter dengan alias tersebut
(`WHERE u.deleted_at IS NULL`). Bentuk cross-join array
(`selectFrom(['users as u', 'posts'])`) menerapkan filter satu kali untuk setiap
entri tabel yang cocok.

Common table expression (CTE) juga ditangani dengan baik: executor mendaftarkan
nama string yang diteruskan ke `with()` / `withRecursive()`, sehingga nama CTE tidak
pernah keliru dianggap sebagai tabel soft-delete — `selectFrom('active_users')` pada
CTE tidak mendapatkan filter. *Isi* CTE tetap dibangun melalui executor dan difilter
seperti biasa.

### Perilaku Pemfilteran {#filtering-behavior}

| Jenis Kueri | Difilter? | Catatan                               |
| ----------- | --------- | ------------------------------------- |
| SELECT      | ✅ Ya     | `WHERE deleted_at IS NULL` otomatis   |
| INSERT      | ❌ Tidak  | Operasi insert tidak terpengaruh      |
| UPDATE      | ✅ Ya     | Dipersempit dengan `deleted_at IS NULL` — baris yang di-soft-delete tidak dapat disentuh |
| DELETE      | ✅ Ya     | Dipersempit dengan `deleted_at IS NULL`; tidak dikonversi menjadi soft delete — gunakan `softDelete()` |

**Penting**: Pernyataan DELETE dipersempit hanya ke baris aktif tetapi TIDAK secara otomatis dikonversi menjadi soft delete. Hal ini memang dirancang demikian demi kesederhanaan dan kejelasan eksplisit. Gunakan metode `softDelete()` untuk melakukan soft delete.

## Contoh Penggunaan {#usage-examples}

### Contoh Pola Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Contoh Pola DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Pola Gabungan (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Skema Basis Data {#database-schema}

Pastikan tabel Anda memiliki kolom deleted_at:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Dukungan Transaksi {#transaction-support}

Ikat repository ke transaksi dengan `withTransaction(trx)` sebelum melakukan perubahan. Memanggil `orm.createRepository` saja tetap mengikat repository ke executor luar.

### Pola Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Pola DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Soft Delete Berantai (Cascade) {#cascade-soft-delete}

Untuk entitas terkait, implementasikan cascade soft delete secara manual:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Plugin secara otomatis diteruskan ke transaksi**, sehingga pemfilteran soft-delete bekerja dengan benar pada kedua pola.

## Penimpaan Per-Kueri {#per-query-override}

Anda dapat mengecualikan kueri tertentu dari filter soft-delete tanpa menonaktifkan
plugin lain dengan menurunkan executor bercakupan metadata.

### Menggunakan withPluginMetadata (Direkomendasikan) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Saluran metadata bersifat terlingkup: hanya plugin yang secara eksplisit membaca kunci
tersebut yang bereaksi terhadapnya. Plugin soft-delete melewati filternya ketika
`metadata.includeDeleted === true`; plugin keamanan seperti RLS sengaja mengabaikan
saluran ini, sehingga pengecualian tersebut tidak dapat memperluas visibilitas tenant.

### Mengapa bukan getRawDb? {#why-not-getrawdb}

`getRawDb()` mengembalikan instans Kysely mentah dan melewati **semua**
interseptor plugin — bukan hanya soft-delete. Jika plugin RLS terpasang, hal itu
mengubah kueri "sertakan baris yang dihapus" yang tampak aman menjadi kebocoran data
lintas-tenant. Cadangkan `getRawDb()` untuk keperluan internal yang benar-benar bebas
plugin dan gunakan `withPluginMetadata` untuk pengecualian terlingkup.

## Praktik Terbaik {#best-practices}

### 1. Desain Skema {#1-schema-design}

Selalu gunakan kolom `deleted_at` yang dapat bernilai null (nullable):

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Indeks Basis Data {#2-database-indexes}

Buat indeks parsial untuk rekaman aktif (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Untuk MySQL dan SQLite, gunakan indeks biasa:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Pembersihan Berkala {#3-periodic-cleanup}

Lakukan hard delete pada rekaman soft-delete yang sudah lama untuk mencegah pembengkakan tabel:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Operasi Berantai (Cascade) {#4-cascade-operations}

Implementasikan cascade soft delete untuk entitas terkait:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Batasan Unik (Unique Constraints) {#5-unique-constraints}

Untuk menegakkan satu baris aktif per email, hapus batasan unik tanpa syarat pada `email` sebagai bagian dari migrasi yang telah ditinjau. `UNIQUE (email, deleted_at)` mengizinkan beberapa baris aktif karena `deleted_at` bersifat nullable. Sebelum memulihkan rekaman yang dihapus, tangani potensi konflik dengan baris aktif yang lebih baru.

PostgreSQL dan SQLite mendukung indeks unik parsial.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Untuk MySQL, indeks nilai tergenerasi yang bernilai `NULL` hanya untuk baris yang dihapus. Cocokkan panjang dan kolasi kolom email sumber. Contoh ini mengasumsikan baris aktif memiliki email non-null.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Validasi Skema (Opsional) {#schema-validation-optional}

Plugin soft-delete secara opsional mendukung validasi skema Zod untuk konfigurasi:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Paket utama `@kysera/soft-delete` tetap berfungsi tanpa Zod terpasang. Impor dari `/schema` hanya jika Anda memerlukan validasi saat runtime.
:::

## Arsitektur {#architecture}

Plugin soft-delete menggunakan lapisan terpadu `@kysera/executor`:

### Antarmuka Plugin {#plugin-interface}

Plugin ini mengimplementasikan antarmuka `Plugin` standar dari `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Cara Kerja {#how-it-works-1}

1. **Intersepsi Kueri**: Hook `interceptQuery()` menambahkan `WHERE deleted_at IS NULL` ke kueri SELECT dan mempersempit cakupan baris pernyataan UPDATE/DELETE
2. **Ekstensi Repository**: Hook `extendRepository()` menambahkan metode soft-delete (softDelete, restore, dll.)
3. **Pengecualian Terlingkup**: Metode ekstensi yang harus menjangkau baris yang di-soft-delete (`restore()`, `findDeleted()`, ...) menggunakan saluran `withPluginMetadata` secara internal alih-alih melewati semua plugin
4. **Dukungan Lintas Pola**: Bekerja dengan pola Repository maupun DAL

Pemeriksaan keberadaan milik `restore()` juga membaca melalui cache baris per-operasi milik `@kysera/core` (v0.10+): ketika plugin audit membungkus pemanggilan yang sama, pengambilan nilai lamanya memiliki visibilitas yang identik dan pemeriksaan tersebut menggunakan kembali SELECT itu alih-alih mengeluarkan kueri kedua. Perilakunya tidak berubah saat plugin berjalan sendirian.

Pada PostgreSQL dan SQLite, `softDelete()` menggabungkan pembacaan ulang pasca-pembaruan menjadi satu pernyataan `UPDATE ... RETURNING` (v0.10+); MySQL dan MSSQL tetap menggunakan jalur dua pernyataan UPDATE + SELECT. Hasil dan error-nya identik di semua dialek.

### Pola Penimpaan Metode (Method Override) {#method-override-pattern}

**PENTING**: Soft delete itu sendiri menggunakan pola **Method Override** — pernyataan `DELETE` tidak pernah dikonversi secara diam-diam:

| Operasi               | Perilaku                                                        |
| --------------------- | --------------------------------------------------------------- |
| ✅ Kueri SELECT       | Difilter secara otomatis (`WHERE deleted_at IS NULL`)           |
| ✅ Pernyataan UPDATE  | Dipersempit dengan `deleted_at IS NULL` — baris yang di-soft-delete tidak dapat disentuh |
| ✅ Pernyataan DELETE  | Dipersempit dengan `deleted_at IS NULL`; TIDAK dikonversi menjadi soft delete |
| ✅ Metode Repository  | Diperluas dengan `softDelete()`, `restore()`, dll.              |
| ✅ Hard delete        | Gunakan metode `hardDelete()` untuk DELETE nyata                |

**Desain ini disengaja demi kesederhanaan dan kejelasan eksplisit.** Pengguna harus secara eksplisit memanggil `softDelete()` alih-alih `delete()` untuk melakukan soft delete.

### Karakteristik Performa {#performance-characteristics}

- **Overhead SELECT**: Minimal (hanya menambahkan satu klausa WHERE)
- **Operasi batch**: Kueri tunggal untuk banyak rekaman
- **Dukungan indeks**: Indeks parsial direkomendasikan (PostgreSQL)
- **Dukungan transaksi**: Kepatuhan ACID penuh
## Lihat Juga {#see-also}

- [Ikhtisar Plugin](/id/docs/plugins/overview)
- [Panduan Pembuatan Plugin](/id/docs/plugins/authoring-guide)
- [Referensi API @kysera/soft-delete](/id/docs/api/soft-delete)
- [Referensi API @kysera/executor](/id/docs/api/executor)
- [Referensi API @kysera/dal](/id/docs/api/dal)
