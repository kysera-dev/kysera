---
title: "@kysera/dal"
description: "Referensi API Functional Data Access Layer"
slug: "/id/docs/api/dal"
locale: "id"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Functional Data Access Layer untuk Kysera - Fungsi kueri, penerusan konteks, dukungan plugin, dan utilitas komposisi.

## Instalasi {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Ringkasan {#overview}

**Dependensi:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` menyediakan pendekatan fungsional untuk akses basis data sebagai alternatif dari pola repositori tradisional. Alih-alih menggunakan class dan metode, Anda menulis **fungsi kueri** yang mudah dikomposisikan, type-safe, dan mudah diuji.

:::info
Teruskan executor Kysera untuk berbagi interceptor kueri seperti filter soft-delete dan kebijakan RLS. Injeksi timestamp dan pencatatan audit merupakan ekstensi repositori. Penulisan DAL secara langsung memerlukan penanganan tersendiri untuk fitur-fitur tersebut.
:::

## Fitur Utama {#key-features}

- **Fungsi Kueri** - Fungsi murni (pure function) sebagai pengganti metode repositori
- **Inferensi Tipe** - Tipe kembalian disimpulkan secara otomatis dari kueri
- **Penerusan Konteks** - Konteks basis data eksplisit (tanpa kontainer dependency injection)
- **Dukungan Plugin** - Intersepsi plugin otomatis melalui integrasi `@kysera/executor`
- **Dukungan Transaksi** - Penanganan transaksi kelas satu dengan propagasi plugin otomatis
- **Utilitas Komposisi** - Menggabungkan kueri dengan `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Dependensi Ramping** - Dependensi runtime hanya pada `@kysera/core` dan `@kysera/executor` (peer: Kysely)
- **Sepenuhnya Bertipe** - Dukungan penuh TypeScript dengan mode strict aktif

## Mulai Cepat {#quick-start}

### Penggunaan Dasar (tanpa plugin) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Dengan Plugin (melalui KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Konsep Inti {#core-concepts}

### Fungsi Kueri {#query-functions}

Fungsi kueri adalah blok penyusun utama dari Functional DAL. Fungsi ini menerima konteks basis data dan argumen, lalu mengembalikan Promise berisi hasilnya:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Inferensi tipe kembalian:** TypeScript secara otomatis menyimpulkan tipe kembalian dari kueri Anda:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Konteks Basis Data {#database-context}

`DbContext` membungkus instans Kysely, Transaction, atau KyseraExecutor, yang menyediakan metadata tentang konteks eksekusi:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transaksi {#transactions}

`withTransaction()` mempertahankan rantai executor aktif, metadata plugin, dan skema. Interceptor yang dinonaktifkan akan tetap nonaktif. Teruskan konteks callback ke setiap kueri yang termasuk dalam transaksi tersebut. Saat menggabungkannya dalam repositori, gunakan [pengikatan ulang transaksi](/id/docs/core-concepts/transactions).

Jalankan beberapa kueri secara atomik di dalam transaksi:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagasi plugin dalam transaksi:** Saat menggunakan `KyseraExecutor`, plugin secara otomatis dipropagasikan ke konteks transaksi:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Utilitas Komposisi {#composition-utilities}

### compose {#compose}

Mengomposisikan dua kueri secara berurutan:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Merangkai beberapa transformasi:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Menjalankan beberapa kueri secara bersamaan:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Menjalankan secara kondisional:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Mengubah hasil berupa array:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Referensi API {#api-reference}

### Manajemen Konteks {#context-management}

#### createContext {#createcontext}

Membuat konteks basis data dari instans basis data mana pun.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Parameter:**

- `db` - Instans basis data (Kysely, Transaction, KyseraExecutor, atau KyseraTransaction)
- `options` - Objek konfigurasi opsional atau boolean (boolean untuk kompatibilitas mundur dengan `isTransaction`)

**Mengembalikan:** `DbContext<DB>` dengan properti berikut:

- `db` - Instans basis data (dibungkus dengan skema jika ditentukan)
- `isTransaction` - Boolean yang menandakan apakah konteks berada di dalam transaksi
- `schema` - Skema PostgreSQL (jika ditentukan)

**Catatan:**

- Mendukung instans Kysely mentah dan KyseraExecutor yang sadar-plugin
- Saat menggunakan KyseraExecutor, plugin secara otomatis dipertahankan di dalam konteks
- Status transaksi dideteksi melalui properti `isTransaction` pada instans basis data
- Konteks bersifat imutabel - setiap modifikasi akan mengembalikan konteks baru
- Ketika `schema` ditentukan, instans db dibungkus dengan `.withSchema(schema)`

**Integrasi dengan @kysera/executor:**

Saat Anda meneruskan `KyseraExecutor` ke `createContext()`, interceptor plugin milik executor secara otomatis tersedia bagi semua kueri yang menggunakan konteks tersebut. Hal ini memungkinkan kueri DAL mendapatkan manfaat pemfilteran otomatis (soft-delete, RLS) tanpa konfigurasi tambahan.

**Contoh:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Fungsi praktis untuk membuat konteks yang dibatasi pada skema tertentu.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parameter:**

- `db` - Instans basis data atau executor (bukan transaksi - gunakan `createContext` untuk transaksi)
- `schema` - Nama skema PostgreSQL untuk membatasi cakupan semua kueri

**Mengembalikan:** `DbContext<DB>` dengan skema yang diterapkan

**Catatan:**

- API yang lebih sederhana daripada `createContext` jika hanya skema yang dibutuhkan
- Tidak menerima `Transaction<DB>` atau `KyseraTransaction<DB>` (hanya tingkat atas)
- Secara internal memanggil `createContext(db, { schema })`

**Kasus Penggunaan:**

1. **Aplikasi multi-tenant (pola schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Pemisahan domain:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Menjalankan sebuah fungsi dengan konteks basis data.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Membuat konteks tanpa transaksi. Mendukung instans Kysely maupun KyseraExecutor.

**Contoh:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Memeriksa apakah konteks berada di dalam transaksi.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Contoh:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Menormalisasi input apa pun yang diterima menjadi `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Mengembalikan input apa adanya jika sudah berupa `DbContext` (dideteksi melalui `isDbContext()`); jika tidak, membungkusnya dengan `createContext()`. Ini adalah normalizer yang sama dengan yang digunakan secara internal oleh utilitas komposisi bawaan (`compose`, `chain`, `parallel`, ...) — gunakan saat menulis kombinator Anda sendiri agar dapat menerima konteks maupun instans basis data mentah secara bergantian:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Pembuatan Kueri {#query-creation}

#### createQuery {#createquery}

Membuat fungsi kueri bertipe.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Fungsi kueri adalah blok penyusun inti dari Functional DAL. Fungsi ini menerima konteks basis data dan argumen, lalu mengembalikan Promise. Tipe hasilnya disimpulkan secara otomatis dari kueri. Mendukung instans Kysely mentah dan KyseraExecutor yang sadar-plugin.

**Contoh:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Membuat fungsi kueri yang mewajibkan transaksi.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Melempar error jika dipanggil di luar konteks transaksi.

**Contoh:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Menjalankan sebuah fungsi di dalam transaksi.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parameter:**

- `db` - Instans basis data (Kysely atau KyseraExecutor) atau `DbContext` yang sudah ada (teruskan konteks untuk mempertahankan skemanya dan mengaktifkan penumpukan savepoint)
- `fn` - Fungsi yang akan dijalankan di dalam konteks transaksi
- `options` - Opsi transaksi opsional (tingkat isolasi, logger, penanganan error rollback - lihat di bawah)

**Mengembalikan:** `Promise<T>` - Hasil dari fungsi

**Catatan:**

- Jika basis data adalah `KyseraExecutor`, plugin secara otomatis dipropagasikan ke konteks transaksi menggunakan `wrapTransaction()`
- Untuk instans Kysely biasa, membuat transaksi Kysely standar tanpa plugin
- Fungsi menerima `DbContext<DB>` dengan `isTransaction: true`
- Mengikuti semantik transaksi Kysely (auto-commit saat berhasil, auto-rollback saat terjadi error)
- Meneruskan `DbContext` yang sudah ada (misalnya dari `createSchemaContext`) akan mempertahankan skemanya dalam konteks transaksi

**Transaksi Bersarang (Savepoint):**

`withTransaction()` mendukung penyarangan (nesting). Saat dipanggil di dalam transaksi yang sudah ada, fungsi ini tidak membuka transaksi tingkat atas baru — melainkan secara otomatis membuat savepoint (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` di MSSQL). Jika berhasil, savepoint dilepaskan; jika fungsi bersarang melempar error, hanya savepoint tersebut yang di-rollback dan transaksi luar tetap utuh:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**Jangan** memanggil `ctx.db.transaction().execute()` di dalam transaksi untuk membuat savepoint — hal itu mencoba membuat transaksi tingkat atas bersarang, yang ditolak oleh Kysely 0.29. Gunakan pemanggilan `withTransaction()` bersarang sebagai gantinya.

**Opsi Transaksi:**

Parameter `options` memungkinkan penentuan tingkat isolasi:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Catatan:** Opsi `isolationLevel` diteruskan ke Kysely, tetapi mungkin tidak didukung oleh semua driver basis data. Periksa dokumentasi basis data dan driver Anda untuk dukungan tingkat isolasi.

**Contoh:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Dengan KyseraExecutor (plugin dipropagasikan):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Utilitas Komposisi {#composition-utilities-1}

#### compose {#compose-1}

Mengomposisikan dua fungsi kueri secara berurutan. Hasil dari kueri pertama diteruskan ke kueri kedua.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Contoh:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Merangkai beberapa operasi pada hasil kueri.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Butuh lebih dari 7 transformasi? Rangkai kueri yang sudah dirangkai: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Contoh:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Menjalankan beberapa kueri secara paralel. Semua kueri menerima argumen yang sama dan dijalankan secara bersamaan.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Contoh:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Menjalankan kueri secara kondisional.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Contoh:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Memetakan hasil kueri.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Contoh:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Tipe TypeScript {#typescript-types}

### DbContext {#dbcontext}

Konteks basis data untuk fungsi kueri. Mendukung instans Kysely mentah maupun KyseraExecutor yang mendukung plugin.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Selalu buat konteks melalui API"}
`DbContext` menyertakan properti penanda `[DB_CONTEXT_SYMBOL]: true`. Literal objek yang dibuat manual seperti `{ db, isTransaction: false }` tidak memiliki penanda tersebut dan gagal pada `isDbContext()` — fungsi DAL akan memperlakukannya sebagai instans basis data mentah (yang antara lain menyebabkan hilangnya pelestarian skema). Selalu buat konteks dengan `createContext()`, `createSchemaContext()`, atau `toContext()`.
:::

**Properti Skema:**

Saat `schema` diatur, semua kueri yang dijalankan melalui `ctx.db` menggunakan skema PostgreSQL yang ditentukan alih-alih bawaan (biasanya 'public'). Skema diterapkan melalui metode `.withSchema()` milik Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Signature fungsi kueri. Fungsi kueri menerima konteks basis data atau instans basis data apa pun beserta argumennya, lalu mengembalikan Promise dengan hasilnya.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Opsi untuk eksekusi transaksi.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Catatan:** Opsi `isolationLevel` hanya berlaku untuk transaksi tingkat atas — opsi ini diatur melalui `transactionBuilder.setIsolationLevel()` milik Kysely sebelum transaksi dimulai. Opsi ini diabaikan untuk pemanggilan bersarang (savepoint), dan dukungan driver bervariasi; periksa dokumentasi basis data dan driver Anda untuk dukungan tingkat isolasi.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Opsi transaksi yang diperluas dengan dukungan logger dan penanganan error rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Contoh:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Error yang dilemparkan saat kueri transaksional dijalankan di luar konteks transaksi.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Mewarisi `DatabaseError` dari `@kysera/core` untuk hierarki error yang konsisten — membawa `code: 'DB_TRANSACTION_FAILED'` dan mendukung `.toJSON()`.

**Pesan bawaan:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Kapan dilemparkan:** Oleh kueri yang dibuat dengan `createTransactionalQuery()` saat dipanggil di luar transaksi.

**Contoh:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Utilitas Inferensi Tipe {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Tipe hasil untuk eksekusi kueri paralel.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Catatan:** Tipe ini memiliki 3 parameter tipe: `DB` (skema basis data), `TArgs` (argumen kueri), dan `T` (objek kueri).

### Simbol dan Utilitas Lanjutan {#advanced-symbols-and-utilities}

Untuk kasus penggunaan lanjutan (pengujian, deteksi konteks kustom, debugging), DAL mengekspor simbol internal:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Simbol yang Diekspor:**

- **`DB_CONTEXT_SYMBOL`** - Simbol yang digunakan untuk mengidentifikasi objek `DbContext`. Periksa apakah suatu objek adalah konteks: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Penanda simbol yang disetel pada instans basis data selama `withTransaction()`. Digunakan untuk deteksi transaksi bersarang.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Simbol yang mencerminkan id savepoint terakhir yang dikeluarkan untuk suatu instans basis data. Penghitungnya sendiri bersifat global-proses dan monotonik — nama savepoint (`kysera_sp_N`) unik di seluruh proses, bukan bernomor `1..n` per transaksi. Hal ini menjamin nama yang bebas tabrakan meskipun melibatkan instans turunan (`withSchema()`, pembungkusan ulang executor).

**Type Guard:**

- **`isDbContext<DB>(obj)`** - Type guard yang mengembalikan `true` jika `obj` adalah objek `DbContext` yang valid

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Simbol Internal"}
Simbol-simbol ini diekspor untuk kasus penggunaan lanjutan, tetapi dianggap sebagai API internal. Gunakan hanya jika diperlukan (misalnya pengujian, debugging, manajemen konteks kustom). Nilai simbol dapat berubah antar versi.
:::

### Tipe Executor yang Diekspor Ulang {#re-exported-executor-types}

Untuk kemudahan, `@kysera/dal` mengekspor ulang tipe-tipe dari `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Tipe yang Diekspor Ulang:**

- **`Plugin`** - Antarmuka plugin untuk membuat plugin kustom
- **`KyseraExecutor<DB>`** - Tipe pembungkus Kysely yang mendukung plugin
- **`KyseraTransaction<DB>`** - Tipe pembungkus Transaction yang mendukung plugin
- **`AnyKyseraExecutor<DB>`** - Gabungan dari KyseraExecutor atau KyseraTransaction
- **`QueryBuilderContext`** - Konteks yang diteruskan ke hook `interceptQuery`
- **`ExecutorConfig`** - Konfigurasi untuk pembuatan executor
- **`KyseraExecutorMarker<DB>`** - Antarmuka penanda untuk mengidentifikasi executor
- **`PluginValidationDetails`** - Detail untuk error validasi plugin
- **`PluginValidationErrorType`** - Tipe error validasi plugin

**Kelas yang Diekspor Ulang:**

- **`PluginValidationError`** - Error yang dilemparkan saat validasi plugin gagal

:::note{title="Fungsi Executor Tidak Diekspor Ulang"}
Fungsi seperti `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()`, dan `wrapTransaction()` **tidak** diekspor ulang dari `@kysera/dal`. Impor fungsi-fungsi tersebut langsung dari `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Fungsi Terkait Skema (bawaan DAL):**

- **`createSchemaContext()`** - Membuat konteks bercakupan skema (lihat di atas)
- **`CreateContextOptions`** - Antarmuka opsi dengan properti `schema`

Lihat [dokumentasi @kysera/executor](/id/docs/api/executor) untuk detail lengkap mengenai tipe dan fungsi executor.

### Pelestarian Skema dalam Transaksi {#schema-preservation-in-transactions}

Saat menggunakan `withTransaction()` dengan konteks yang mengaktifkan skema, teruskan **konteks itu sendiri** (bukan `ctx.db`) dan skema akan otomatis dipertahankan:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Cara kerjanya:**

1. `withTransaction()` memeriksa argumen pertamanya dengan `isDbContext()` — hanya `DbContext` asli (yang membawa penanda `DB_CONTEXT_SYMBOL`) yang mengekspos `schema` milik induknya
2. Transaksi dibungkus dengan `.withSchema()` menggunakan skema induk
3. Konteks yang dihasilkan memiliki `isTransaction: true` dan `schema` yang disetel
4. Savepoint bersarang juga mempertahankan skema

:::caution{title="Teruskan konteks, bukan ctx.db"}
Jika Anda meneruskan `ctx.db` (atau executor mentah) alih-alih konteks, `isDbContext()` mengembalikan `false` dan `txCtx.schema` akan menjadi `undefined` — jaminan `txCtx.schema === 'tenant_123'` hanya berlaku jika `DbContext` itu sendiri yang diteruskan ke `withTransaction()`.
:::

## Integrasi Plugin {#plugin-integration}

:::tip{title="Integrasi KyseraExecutor"}
**DAL terintegrasi secara mulus dengan `@kysera/executor` untuk dukungan plugin!** Saat Anda meneruskan `KyseraExecutor` ke kueri DAL, plugin interceptor kueri seperti `@kysera/soft-delete` dan `@kysera/rls` diterapkan secara otomatis.
:::

### Cara Kerja Dukungan Plugin {#how-plugin-support-works}

DAL terintegrasi dengan `@kysera/executor` untuk mengaktifkan dukungan plugin. Integrasi ini bekerja melalui dua mekanisme sistem plugin:

1. **`interceptQuery`** - Memodifikasi query builder (menambahkan klausa WHERE, filter, kebijakan) - **✅ Didukung penuh di DAL melalui KyseraExecutor**
2. **`extendRepository`** - Menambahkan metode ke repositori (softDelete, restore, dll.) - **⚠️ Khusus repositori (tidak berlaku untuk DAL)**

### Menggunakan Plugin dengan DAL {#using-plugins-with-dal}

Untuk menggunakan plugin dengan DAL, buat `KyseraExecutor` dengan plugin Anda dan teruskan ke fungsi kueri Anda:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Apa yang Anda dapatkan dengan DAL + KyseraExecutor:**

- ✅ **Interceptor Kueri** (`interceptQuery`) - Pemfilteran otomatis dan kebijakan RLS (audit logging berbasis `extendRepository` dan tidak diterapkan pada jalur DAL — lihat matriks di bawah)
- ✅ **Propagasi Plugin Transaksi** - Plugin otomatis bekerja di dalam `withTransaction()`
- ✅ **Keamanan Tipe** - Dukungan penuh TypeScript dengan skema basis data yang tetap terjaga
- ⚠️ **Tanpa Ekstensi Repositori** (`extendRepository`) - Metode praktis seperti `repo.softDelete()` tidak tersedia

DAL mendapatkan pemfilteran dan kebijakan otomatis, tetapi tidak mendapatkan metode praktis tersebut. Ini sangat cocok untuk operasi yang banyak membaca (read-heavy) dan kueri kompleks saat Anda menginginkan perilaku plugin tanpa boilerplate repositori.

### Matriks Kompatibilitas Plugin {#plugin-compatibility-matrix}

| Plugin                | Repositori                       | DAL dengan KyseraExecutor          | DAL tanpa KyseraExecutor            |
| --------------------- | -------------------------------- | ---------------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | Pemfilteran otomatis + metode    | Pemfilteran otomatis ✅            | Pemfilteran manual diperlukan       |
| `@kysera/timestamps`  | Timestamp otomatis               | N/A (menggunakan extendRepository) | Timestamp manual diperlukan         |
| `@kysera/audit`       | Pencatatan otomatis + metode     | N/A (menggunakan extendRepository) | Pencatatan manual diperlukan        |
| `@kysera/rls`         | Pemfilteran otomatis + validasi  | Pemfilteran otomatis ✅            | Konteks tersedia, pemfilteran manual |

### Contoh Plugin {#plugin-examples}

#### Penggunaan Plugin Dasar {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transaksi dengan Propagasi Plugin {#transactions-with-plugin-propagation}

Saat menggunakan `withTransaction()` dengan `KyseraExecutor`, plugin secara otomatis dipropagasikan ke konteks transaksi:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Bagaimana konteks transaksi dipertahankan**

Builder transaksi tingkat atas dibuat dari basis data atau konteks yang diberikan. Executor Kysera meneruskan interceptor aktif dan metadatanya ke transaksi. DAL menandainya sebagai transaksional, mempertahankan skema induk, dan meneruskannya ke callback. Merekonstruksi rantai dari daftar lengkap plugin yang dikonfigurasi akan mengaktifkan kembali interceptor yang dinonaktifkan. Instans Kysely mentah tidak memiliki rantai Kysera untuk diwarisi.

### Pola Integrasi Manual (Tanpa KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Jika Anda tidak menggunakan `KyseraExecutor`, Anda tetap dapat mengimplementasikan perilaku mirip plugin secara manual:

#### Soft Delete di DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Timestamp di DAL {#timestamps-in-dal}

Gunakan `formatTimestampForDb` dari `@kysera/core` untuk string timestamp yang sesuai dialek (MySQL/MSSQL menolak pemisah `T` dan akhiran `Z` milik ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Konteks RLS di DAL {#rls-context-in-dal}

Konteks RLS (`rlsContext`) dapat diakses di DAL, tetapi Anda harus menerapkan filter secara manual:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Membuat Middleware yang Dapat Digunakan Ulang {#creating-reusable-middleware}

Untuk perilaku mirip plugin yang konsisten di seluruh kueri DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Kapan Menggunakan DAL vs Repository {#when-to-use-dal-vs-repository}

| Skenario                                            | Repository      | DAL dengan KyseraExecutor | DAL tanpa KyseraExecutor |
| --------------------------------------------------- | --------------- | ------------------------- | ------------------------ |
| Operasi CRUD dengan validasi                        | ✅ Lebih baik   | ⚠️ Validasi manual        | ⚠️ Validasi manual       |
| Kueri kustom yang kompleks                          | ⚠️ Terbatas     | ✅ Sangat baik            | ✅ Sangat baik           |
| Transaksi multi-tabel                               | ⚠️ Bertele-tele | ✅ Lebih baik             | ✅ Lebih baik            |
| Vertical Slice Architecture                         | ⚠️ Kurang ideal | ✅ Ideal                  | ✅ Ideal                 |
| Inferensi tipe maksimal                             | ⚠️ Sedang       | ✅ Sangat baik            | ✅ Sangat baik           |
| Tree-shaking                                        | ⚠️ Sedang       | ✅ Sangat baik            | ✅ Sangat baik           |
| Plugin interceptor kueri (soft-delete, RLS)         | ✅ Bawaan       | ✅ Bawaan                 | ❌ Manual                |
| Plugin ekstensi repository (audit, stempel waktu)   | ✅ Bawaan       | ❌ Tidak didukung         | ❌ Tidak didukung        |
| Multi-tenant dengan RLS                             | ✅ Bawaan       | ✅ Bawaan                 | ⚠️ Penyaringan manual    |
| Ukuran bundle                                       | ~12 KB          | ~7 KB                     | ~7 KB                    |

## Menggabungkan DAL dan Repository (Pola CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Anda dapat menggunakan kedua pola dalam aplikasi yang sama untuk tujuan yang berbeda. Ini disebut **pola CQRS-lite**: Repository untuk penulisan (Commands), DAL untuk pembacaan (Queries).

### Pendekatan 1: KyseraExecutor Bersama (Direkomendasikan) {#approach-1-shared-kyseraexecutor-recommended}

Gunakan satu `KyseraExecutor` untuk kueri DAL maupun pola Repository. Ini memastikan perilaku plugin yang konsisten:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Pendekatan 2: Konteks Transaksi createORM (Lebih Sederhana) {#approach-2-createorm-transaction-context-simpler}

Gunakan konteks transaksi manajer repository secara langsung untuk kueri Repository dan DAL. Konteks transaksi tersebut adalah `DbContext`, yang dapat diterima oleh kueri DAL:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Konteks Plugin Bersama"}
Kedua pendekatan memastikan perilaku plugin yang konsisten di seluruh Repository dan DAL:

- **Interceptor kueri** (`interceptQuery`) digunakan bersama - kedua pola mendapatkan penyaringan dan kebijakan otomatis
- **Ekstensi repository** (`extendRepository`) hanya untuk Repository - metode seperti `softDelete()` dan `restore()`
- **Konteks transaksi** - Plugin secara otomatis merambat ke kueri transaksional di kedua pola
  :::

**Manfaat pola CQRS-lite:**

- ✅ **Repository untuk penulisan** - Validasi, metode ekstensi (softDelete, restore, audit)
- ✅ **DAL untuk pembacaan kompleks** - Join multi-tabel, agregasi, kueri kustom
- ✅ **Penyaringan soft-delete bersama** - Perilaku konsisten di kedua pola
- ✅ **Kebijakan RLS bersama** - Aturan keamanan yang sama untuk pembacaan dan penulisan
- ✅ **Transaksi yang konsisten** - Kedua pola bekerja mulus dalam transaksi yang sama
- ✅ **Komposisi type-safe** - Dukungan penuh TypeScript di seluruh pola

## Contoh Lengkap {#complete-example}

Teruskan instance Kysely yang sudah ada ke `createDashboard` sekali saat startup. Untuk setiap permintaan, berikan ID pengguna dan ID tenant numerik dari lapisan autentikasi Anda. Kedua kueri menggunakan transaksi yang sama dan mengecualikan baris yang telah dihapus. Jika pengguna tidak ditemukan atau berada di luar tenant, kueri kedua tidak pernah dijalankan. Panggil `close` sebelum menghancurkan database pool.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Lihat Juga {#see-also}

- [API Executor](/id/docs/api/executor) - Referensi sistem plugin dan KyseraExecutor
- [Panduan Repository vs DAL](/id/docs/guides/dal-vs-repository) - Perbandingan mendetail dan panduan keputusan
- [API Repository](/id/docs/api/repository) - Referensi pola Repository
- [Plugin Soft Delete](/id/docs/plugins/soft-delete) - Dokumentasi plugin soft delete
- [Plugin RLS](/id/docs/plugins/rls) - Dokumentasi plugin Row-Level Security
