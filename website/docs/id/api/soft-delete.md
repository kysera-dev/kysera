---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Referensi API plugin soft delete"
slug: "/id/docs/api/soft-delete"
locale: "id"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin soft delete untuk Kysera - Tandai rekaman sebagai terhapus tanpa menghapusnya secara permanen dari basis data.

## Instalasi {#installation}

```bash
npm install @kysera/soft-delete
```

## Ringkasan {#overview}

| Metrik                  | Nilai                                              |
| ----------------------- | -------------------------------------------------- |
| **Ukuran Bundel**       | ~4 KB (diperkecil)                                 |
| **Dependensi**          | @kysera/core                                       |
| **Peer Dependencies**   | @kysera/executor, kysely >=0.29.0, zod (opsional)  |

## Ekspor {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Ekspor Terpisah"}
`SoftDeleteOptionsSchema` dan `SoftDeleteOptionsSchemaType` **tidak** diekspor dari akar paket. Impor keduanya dari `@kysera/soft-delete/schema` — hal ini menjaga Zod tetap menjadi dependensi opsional.
:::

## Arsitektur {#architecture}

Plugin soft-delete menggunakan **Lapisan Eksekusi Terpadu** (`@kysera/executor`) agar berfungsi dengan pola **Repository** maupun **DAL**:

- **Antarmuka Plugin**: Mengimplementasikan antarmuka standar `Plugin` dari `@kysera/executor`
- **Intersepsi Kueri**: Menggunakan hook `interceptQuery()` untuk memfilter rekaman yang telah di-soft-delete dari kueri SELECT dan mempersempit cakupan baris pernyataan UPDATE/DELETE
- **Ekstensi Repository**: Menggunakan hook `extendRepository()` untuk menambahkan metode soft-delete ke repository
- **Opt-Out Tercakup**: Menggunakan kanal `withPluginMetadata()` dari executor ketika sebuah kueri harus melihat baris yang telah di-soft-delete, sambil menjaga semua plugin lain tetap aktif

### Cara Kerja {#how-it-works}

1. Executor membungkus Kysely dengan Proxy yang mencegat pemanggilan `.selectFrom()`, `.updateTable()`, dan `.deleteFrom()`
2. Ketika kueri dibangun, `interceptQuery()` milik plugin dipanggil
3. Plugin menambahkan `WHERE deleted_at IS NULL` ke query builder — memfilter hasil SELECT dan mempersempit cakupan baris UPDATE/DELETE
4. Kueri yang telah difilter dieksekusi
5. Mekanisme ini bekerja secara otomatis pada **pola Repository maupun DAL**

## softDeletePlugin {#softdeleteplugin}

Membuat instans plugin soft delete.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Contoh Konfigurasi {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Pola Repository {#repository-pattern}

Ketika digunakan dengan `@kysera/repository`, plugin memperluas repository dengan metode tambahan.

### Penyiapan dengan Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Antarmuka SoftDeleteMethods {#softdeletemethods-interface}

Repository diperluas dengan metode-metode berikut:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Melakukan soft delete pada rekaman dengan mengatur timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parameter:**

- `id` - Primary key dari rekaman

**Nilai Kembalian:** Rekaman yang telah di-soft-delete dengan `deleted_at` terisi

**Melempar:** `NotFoundError` jika rekaman tidak ada

**Contoh:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Memulihkan rekaman yang telah di-soft-delete dengan mengosongkan timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parameter:**

- `id` - Primary key dari rekaman

**Nilai Kembalian:** Rekaman yang telah dipulihkan dengan `deleted_at` bernilai null

**Melempar:**

- `NotFoundError` jika rekaman tidak ada
- `RecordNotDeletedError` jika rekaman ada tetapi tidak berstatus soft-deleted
- `SoftDeleteError` jika rekaman menghilang di tengah proses pemulihan (race condition)

Ketiga kelas kesalahan tersebut diekspor dari `@kysera/core`.

**Contoh:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Menghapus rekaman secara permanen dari basis data (melewati soft delete).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parameter:**

- `id` - Primary key dari rekaman

**Contoh:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Mencari rekaman berdasarkan ID termasuk rekaman yang telah di-soft-delete.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parameter:**

- `id` - Primary key dari rekaman

**Nilai Kembalian:** Rekaman atau `null` jika tidak ditemukan

**Contoh:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Mencari semua rekaman termasuk yang telah di-soft-delete.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Nilai Kembalian:** Array berisi semua rekaman termasuk yang telah di-soft-delete

**Contoh:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Mencari rekaman yang berstatus soft-deleted saja.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Nilai Kembalian:** Array berisi rekaman yang berstatus soft-deleted saja

**Contoh:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Melakukan soft delete pada banyak rekaman dalam satu kueri (operasi massal).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parameter:**

- `ids` - Array berisi primary key

**Nilai Kembalian:** Array berisi rekaman yang telah di-soft-delete

**Catatan:** Jika beberapa ID tidak ditemukan, peringatan akan dicatat dan hasil parsial dikembalikan. Operasi ini tidak melempar kesalahan untuk rekaman yang hilang -- pemanggil dapat memeriksa panjang array yang dikembalikan untuk mendeteksi rekaman yang hilang.

**Contoh:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Memulihkan banyak rekaman yang telah di-soft-delete dalam satu kueri (operasi massal).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parameter:**

- `ids` - Array berisi primary key

**Nilai Kembalian:** Array berisi rekaman yang telah dipulihkan

**Contoh:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Menghapus banyak rekaman secara permanen dalam satu kueri (operasi massal).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parameter:**

- `ids` - Array berisi primary key

**Contoh:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Pola DAL {#dal-pattern}

Plugin ini bekerja secara mulus dengan `@kysera/dal` melalui lapisan executor terpadu.

### Penyiapan dengan DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Dukungan Transaksi (DAL) {#transaction-support-dal}

Plugin diteruskan secara otomatis ke transaksi:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Melewati Filter (DAL) {#bypassing-filters-dal}

Untuk menyertakan baris yang telah di-soft-delete dalam kueri DAL, turunkan executor
bercakupan metadata dengan `withPluginMetadata()` — hanya filter soft-delete yang dinonaktifkan, dan
setiap plugin lainnya (RLS, timestamp, ...) tetap aktif:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Hindari getRawDb() untuk hal ini"}
`getRawDb()` melewati **semua** interceptor plugin, bukan hanya soft-delete. Dengan
plugin RLS terpasang, hal ini juga menghapus pemfilteran tenant — menyebabkan kebocoran data
lintas tenant. Gunakan `withPluginMetadata()` untuk opt-out tercakup.
:::

## Pola CQRS-lite {#cqrs-lite-pattern}

Gabungkan Repository (penulisan) dan DAL (pembacaan) dengan plugin bersama:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Pemfilteran Kueri Otomatis {#automatic-query-filtering}

Plugin secara otomatis menyaring rekaman yang telah di-soft-delete dari kueri SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implementasi Intersepsi Kueri {#query-interception-implementation}

Plugin menggunakan `interceptQuery()` dari antarmuka Plugin `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Cara kerja:**

1. `createExecutor` membungkus Kysely dengan Proxy
2. Ketika `.selectFrom()`, `.updateTable()`, atau `.deleteFrom()` dipanggil, hook `interceptQuery()` milik plugin dipanggil
3. Filter `WHERE deleted_at IS NULL` diterapkan pada query builder — memfilter hasil SELECT dan mempersempit cakupan baris UPDATE/DELETE
4. Kueri yang telah dimodifikasi dieksekusi
5. Bekerja secara otomatis pada **pola Repository maupun DAL**

## Pola Method Override {#method-override-pattern}

**PENTING**: Soft delete itu sendiri menggunakan pola **Method Override** — sebuah `DELETE` tidak pernah dikonversi secara diam-diam:

- ✅ **Kueri SELECT** difilter secara otomatis untuk mengecualikan rekaman yang telah di-soft-delete
- ✅ **Pernyataan UPDATE/DELETE** dipersempit dengan `deleted_at IS NULL` (baris yang telah di-soft-delete tidak dapat disentuh)
- ❌ **Operasi DELETE** TIDAK dikonversi secara otomatis menjadi soft delete
- ✅ Gunakan metode `softDelete()` secara eksplisit alih-alih `delete()`
- ✅ Gunakan metode `hardDelete()` untuk melewati soft delete dan melakukan DELETE yang sesungguhnya

Desain ini disengaja demi kesederhanaan dan kejelasan eksplisit.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Dukungan Transaksi {#transaction-support}

Operasi soft delete mematuhi properti ACID dan bekerja dengan benar bersama transaksi.

### Transaksi Pola Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Transaksi Pola DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Pola Cascade Soft Delete {#cascade-soft-delete-pattern}

Untuk entitas terkait, implementasikan cascade soft delete secara manual:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Opt-Out Tercakup {#withpluginmetadata---scoped-opt-out}

Metode ekstensi yang harus menjangkau baris yang telah di-soft-delete (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...) menurunkan executor bercakupan metadata
dengan `withPluginMetadata()` dari `@kysera/executor`. Hanya filter soft-delete
yang bereaksi terhadap metadata tersebut; setiap plugin lainnya tetap aktif:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Mengapa tidak menggunakan getRawDb()?"}
Jalan pintas `getRawDb()` sebelumnya melewati **semua** plugin — bila digabungkan dengan RLS,
`findAllWithDeleted()` membocorkan baris milik tenant lain. `getRawDb()` tetap
tersedia untuk internal yang benar-benar bebas plugin, tetapi opt-out tercakup sebaiknya menggunakan
`withPluginMetadata()`.
:::

## Skema Basis Data {#database-schema}

Pastikan tabel Anda memiliki kolom `deleted_at`:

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

## Tipe TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Parameter kedua adalah tipe repository dasar Anda — hasilnya menggabungkan metode-metodenya dengan `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Tipe Skema Basis Data {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Tipe Plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Pertimbangan Performa {#performance-considerations}

### Operasi Batch {#batch-operations}

Operasi batch menggunakan satu kueri yang efisien:

| Rekaman | Waktu Loop | Waktu Batch | Percepatan |
| ------- | ---------- | ----------- | ---------- |
| 10      | 200ms      | 15ms        | 13x        |
| 100     | 2000ms     | 20ms        | 100x       |
| 1000    | 20000ms    | 50ms        | 400x       |

### Indeks Parsial (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Performa Kueri {#query-performance}

Filter soft-delete hanya menambah overhead minimal:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Praktik Terbaik {#best-practices}

### 1. Gunakan deleted_at yang Nullable {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Tangani Cascade Delete {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Bersihkan Rekaman Lama {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Gabungkan dengan Plugin Lain {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Gunakan Metode Eksplisit {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Penanganan Kesalahan {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Contoh Lengkap {#complete-examples}

### Contoh Pola Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Contoh Pola DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Contoh CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Lihat Juga {#see-also}

- [Panduan Plugin Soft Delete](/id/docs/plugins/soft-delete)
- [@kysera/executor](/id/docs/api/executor) - Lapisan Eksekusi Terpadu
- [@kysera/repository](/id/docs/api/repository) - Pola Repository
- [@kysera/dal](/id/docs/api/dal) - Data Access Layer
- [@kysera/audit](/id/docs/api/audit) - Pencatatan Audit
