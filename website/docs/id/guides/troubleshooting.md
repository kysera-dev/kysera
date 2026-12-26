---
title: "Pemecahan Masalah & FAQ"
description: "Masalah umum, solusi, dan pertanyaan yang sering diajukan untuk Kysera"
slug: "/id/docs/guides/troubleshooting"
locale: "id"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Pemecahan Masalah & FAQ {#troubleshooting-faq}

Panduan ini membahas masalah umum yang mungkin Anda temui saat menggunakan Kysera beserta solusi dan langkah penanganannya.

## Pemecahan Masalah {#troubleshooting}

### Galat Umum {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Penyebab:** Microsoft SQL Server memerlukan klausa `ORDER BY` saat menggunakan paginasi berbasis offset.

**Solusi:** Selalu sertakan `.orderBy()` sebelum memanggil metode paginasi:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Saat menggunakan helper paginasi:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Galat "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Penyebab:** Kursor berasal dari kueri yang berbeda atau telah rusak/diubah.

**Solusi:** Pastikan kursor sesuai dengan kolom yang ditentukan di `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Penting:** Kursor bersifat spesifik untuk tiap kueri dan tidak dapat digunakan kembali di kueri atau urutan kolom yang berbeda.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Penyebab:** Dependensi tidak tersedia. Paket executor diperlukan untuk fungsionalitas plugin.

**Solusi:** Instal paket executor:

```bash
pnpm add @kysera/executor
```

Pastikan semua paket telah diperbarui:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Plugin tidak mencegat kueri {#plugin-not-intercepting-queries}

**Penyebab:** Menggunakan instans Kysely mentah alih-alih executor.

**Solusi:** Buat dan gunakan executor bersama plugin Anda:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Untuk pola Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Untuk pola DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Galat tipe dengan kode spesifik dialek {#type-errors-with-dialect-specific-code}

**Penyebab:** Penanganan boolean dan tipe data berbeda di tiap basis data.

**Solusi:** Gunakan nilai atau utilitas yang spesifik untuk dialek terkait:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Batas waktu koneksi habis pada MSSQL {#connection-timeout-with-mssql}

**Penyebab:** Basis data belum ada, string koneksi salah, atau terdapat masalah jaringan.

**Solusi:** Verifikasi konfigurasi Tedious Anda dan pastikan basis data sudah tersedia:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Buat basis data jika belum ada:

```sql
CREATE DATABASE kysera_test;
```

---

### Masalah Performa {#performance-issues}

#### Paginasi offset lambat pada dataset besar {#slow-offset-pagination-on-large-datasets}

**Masalah:** Paginasi offset menjadi makin lambat seiring meningkatnya offset karena basis data harus memindai dan melewati baris-baris sebelumnya.

**Solusi:** Gunakan paginasi berbasis kursor untuk dataset besar:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Tolok Ukur:** Paginasi kursor mempertahankan waktu kueri ~1-2ms terlepas dari posisinya, sedangkan paginasi offset dapat menurun hingga 100ms+ pada offset yang besar.

---

#### Masalah memori pada set hasil yang besar {#memory-issues-with-large-result-sets}

**Masalah:** Memuat ribuan baris ke dalam memori menyebabkan galat kehabisan memori.

**Solusi:** Gunakan streaming bawaan Kysely atau batasi ukuran halaman:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Catatan:** Kysera tidak menyediakan utilitas `executeStream` terpisah. Gunakan metode `.stream()` bawaan Kysely secara langsung untuk melakukan streaming pada dataset besar.

---

#### Kueri lambat saat menggunakan plugin {#slow-queries-with-plugins}

**Masalah:** Beberapa plugin yang dirangkai bersama memperlambat eksekusi kueri.

**Solusi:** Urutan eksekusi plugin sudah tetap berdasarkan `priority` (nilai lebih tinggi berjalan lebih dulu: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — urutan array yang Anda berikan tidak berpengaruh. Optimalkan dengan cara:

1. Menggunakan indeks basis data pada kolom yang difilter oleh plugin
2. Melakukan profiling dengan `withDebug` dari `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Pertanyaan Umum {#general-questions}

#### P: Bisakah saya menggunakan Kysera tanpa executor? {#q-can-i-use-kysera-without-the-executor}

**J:** Bisa, tetapi plugin tidak akan mencegat kueri. Utilitas inti (paginasi, penguraian galat, pencatatan log) tetap bekerja dengan Kysely mentah:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Untuk fungsionalitas plugin secara penuh (soft-delete, RLS, audit, dll.), gunakan `createExecutor()`.

---

#### P: Basis data apa saja yang didukung? {#q-which-databases-are-supported}

**J:** Kysera mendukung semua basis data yang didukung oleh Kysely:

| Basis Data         | Teruji | Catatan                               |
| ------------------ | ------ | ------------------------------------- |
| PostgreSQL         | ✅     | Target pengembangan utama             |
| MySQL              | ✅     | Dukungan penuh                        |
| SQLite             | ✅     | Nilai boolean menggunakan 1/0         |
| MSSQL (SQL Server) | ✅     | Memerlukan ORDER BY untuk OFFSET      |
| PlanetScale        | ⚠️     | Kompatibel dengan MySQL               |
| CockroachDB        | ⚠️     | Kompatibel dengan PostgreSQL          |
| Oracle             | ❓     | Belum diuji, seharusnya berfungsi lewat Kysely |

---

#### P: Bagaimana cara menangani tipe boolean yang berbeda di tiap basis data? {#q-how-do-i-handle-different-boolean-types-across-databases}

**J:** Gunakan nilai spesifik dialek atau buat utilitas abstraksi:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### P: Bisakah saya menggunakan beberapa plugin sekaligus? {#q-can-i-use-multiple-plugins-together}

**J:** Ya, berikan sebuah array ke `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Perlu dicatat bahwa `timestampsPlugin` dan `auditPlugin` hanya bekerja melalui `extendRepository` — keduanya tidak melakukan apa pun pada kueri executor langsung atau DAL. Untuk mendapatkan stempel waktu otomatis dan pencatatan audit, gunakan `createORM()` serta repositori yang dibuat dengan `orm.createRepository()`.

Urutan array tidak berpengaruh: urutan eksekusi ditentukan dari `priority` masing-masing plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### P: Bagaimana cara menjalankan pengujian terhadap beberapa basis data? {#q-how-do-i-run-tests-against-multiple-databases}

Jalankan perintah berikut di direktori root checkout Kysera dengan engine
Docker dan Compose lokal. Pratinjau akan mencantumkan langkah-langkahnya tanpa menghubungi Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Skrip `test:docker` memanggil `xec test-docker`. Perintah ini menjalankan proyek
PostgreSQL dan MySQL sementara, menunggu hingga siap, menjalankan rangkaian pengujian
secara berurutan, lalu membersihkannya. Opsi `--mssql` menambahkan SQL Server eksperimental.
Lihat [Penyiapan Docker](/id/docs/guides/multi-database#docker-setup) untuk detailnya.

Untuk layanan pengujian khusus yang sudah ada, atur host dan port-nya terlebih dahulu.
Gunakan `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
untuk memilih PostgreSQL dan menonaktifkan penemuan layanan jaringan lainnya.
Flag yang tidak disetel dapat memicu pemeriksaan port lokal.

Pada rangkaian pengujian aplikasi terpisah, gunakan flag opt-in eksplisit untuk setiap
layanan.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### P: Berapa ukuran halaman maksimum? {#q-whats-the-maximum-page-size}

**J:** Batas maksimumnya adalah **10.000 item per halaman**. Batas yang lebih tinggi akan dipangkas secara internal — batas ini bersifat privat di dalam modul, sehingga tidak dapat diimpor atau dikonfigurasi:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Mengapa ada batasan ini?**

- Mencegah masalah memori yang tidak disengaja
- Melindungi basis data dari kueri yang mahal
- Mendorong penggunaan paginasi kursor untuk dataset besar

**Untuk menimpa batas ini (tidak disarankan):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Pertanyaan Repository & DAL {#repository--dal-questions}

#### P: Sebaiknya saya menggunakan Repository atau DAL? {#q-should-i-use-repository-or-dal}

**J:** Gunakan keduanya bersama-sama (pola CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Gunakan Repository saat:**
- Operasi CRUD
- Membutuhkan validasi Zod
- Mutasi yang type-safe
- Bekerja dengan entitas tunggal

**Gunakan DAL saat:**
- Join yang kompleks
- Agregasi
- Kueri kustom
- Operasi baca-saja (read-only)

---

#### P: Bagaimana cara berbagi plugin antara Repository dan DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**J:** Executor memungkinkan pembagian plugin:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### P: Bisakah saya menonaktifkan plugin untuk kueri tertentu? {#q-can-i-disable-plugins-for-specific-queries}

**J:** Ya — lewati semua plugin menggunakan instans Kysely mentah, atau nonaktifkan perilaku satu plugin saja melalui metadata per kueri:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Sebagai alternatif, gunakan metadata plugin per kueri — soft-delete melewatkan filternya ketika `includeDeleted` disetel:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Pertanyaan Plugin {#plugin-questions}

#### P: Bagaimana cara membuat plugin kustom? {#q-how-do-i-create-custom-plugins}

**J:** Implementasikan antarmuka `Plugin` dari `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Plugin Kysera mencegat **query builder** (`interceptQuery`), bukan AST kueri. Hook `transformQuery` merupakan bagian dari API `KyselyPlugin` milik Kysely sendiri — jika Anda memerlukan transformasi tingkat AST, buat plugin Kysely dan pasang dengan `db.withPlugin()`.

Lihat plugin yang sudah ada sebagai contoh:
- `@kysera/soft-delete` - Injeksi klausa WHERE sederhana
- `@kysera/rls` - Pemfilteran berbasis tenant
- `@kysera/audit` - Metode ekstensi repositori (pencatatan audit + pemulihan)

---

#### P: Apakah plugin berfungsi di dalam transaksi? {#q-do-plugins-work-with-transactions}

**J:** Ya, plugin tetap dipertahankan di dalam transaksi:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Untuk Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Sumber Daya Tambahan {#additional-resources}

- [Konsep Inti](/id/docs/core-concepts/overview)
- [Panduan Paginasi](/id/docs/guides/pagination)
- [Panduan Penanganan Galat](/id/docs/core-concepts/error-handling)
- [Pengembangan Plugin](/id/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Masih mengalami kendala?** [Buat issue di GitHub](https://github.com/kysera-dev/kysera/issues/new) dengan menyertakan:
- Versi Kysera (`@kysera/core`, `@kysera/executor`, dll.)
- Jenis dan versi basis data
- Kode reproduksi minimal
- Pesan galat dan stack trace
