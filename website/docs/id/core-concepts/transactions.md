---
title: "Transaksi"
description: "Manajemen transaksi yang komprehensif di Kysera"
slug: "/id/docs/core-concepts/transactions"
locale: "id"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transaksi {#transactions}

Kysera menyediakan **tiga pola transaksi** untuk berbagai kasus penggunaan, yang dibangun di atas lapisan fondasi **@kysera/executor**. Hal ini memastikan plugin bekerja secara otomatis di dalam transaksi melalui propagasi plugin yang konsisten.

## Ringkasan Pola Transaksi {#transaction-patterns-overview}

| Pola | Paket | Paling Cocok Untuk | Savepoint | Plugin |
|------|-------|-------------------|-----------|--------|
| **DAL `withTransaction`** | `@kysera/dal` | Kueri fungsional, transaksi bersarang | ✅ Ya | ✅ Ya |
| **Repository ORM `transaction()`** | `@kysera/repository` | Beberapa repository, alur kompleks | ✅ Ya (melalui DAL) | ✅ Ya |
| **Base Repository `transaction()`** | `@kysera/repository` | Operasi repository tunggal | ✅ Ya (melalui DAL) | ✅ Ya (melalui DAL) |

:::tip{title="Rekomendasi"}
Gunakan **Pola 1** (DAL `withTransaction`) atau **Pola 2** (ORM `transaction()`) untuk sebagian besar kasus penggunaan. Keduanya menyediakan dukungan savepoint, propagasi plugin, dan komposabilitas yang lebih baik.
:::

## Pola 1: DAL `withTransaction` (Direkomendasikan) {#pattern-1-dal-withtransaction-recommended}

**API transaksi utama dengan dukungan savepoint dan propagasi plugin.**

### Kapan Digunakan {#use-when}

- Bekerja dengan kueri DAL fungsional
- Membutuhkan transaksi bersarang (savepoint otomatis)
- Membutuhkan filter plugin di dalam transaksi
- Membutuhkan fleksibilitas dan kontrol maksimum

### Fitur {#features}

✅ Penanganan savepoint otomatis untuk pemanggilan bersarang
✅ Intersepsi plugin tetap dipertahankan
✅ Bekerja dengan `KyseraExecutor`
✅ Kontrol tingkat isolasi
✅ Rollback error dengan propagasi opsional

### Contoh Dasar {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Transaksi Bersarang dengan Savepoint {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Dengan Tingkat Isolasi {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Tingkat isolasi yang tersedia:**
- `read uncommitted`
- `read committed` (default untuk sebagian besar basis data)
- `repeatable read`
- `serializable`

## Pola 2: Repository ORM `transaction()` (Direkomendasikan untuk Pola Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API transaksi tingkat tinggi untuk bekerja dengan beberapa repository.**

### Kapan Digunakan {#use-when-1}

- Menggunakan pola Repository (`createORM`)
- Perlu mengoordinasikan beberapa repository
- Menginginkan API repository yang bersih (tanpa meneruskan executor)
- Membutuhkan plugin bersama repository

### Fitur {#features-1}

✅ Secara internal menggunakan `withTransaction` (savepoint + plugin)
✅ API yang bersih - tanpa meneruskan executor
✅ Bekerja dengan repository yang diperluas oleh plugin
✅ Propagasi konteks yang type-safe

### Contoh {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repository tidak bergabung ke transaksi secara otomatis"}
Repository yang dibuat dengan `orm.createRepository()` tetap terikat pada executor dasar. Memanggil `userRepo.create()` secara langsung di dalam `orm.transaction()` akan berjalan **di luar** transaksi — operasi tulis tidak akan di-rollback bersama transaksi tersebut. Selalu ikat ulang dengan `repo.withTransaction(trx)` di dalam callback; repository yang diikat ulang mempertahankan semua plugin.
:::

### Pola CQRS-lite {#cqrs-lite-pattern}

Gabungkan Repository (operasi tulis) dengan DAL (operasi baca kompleks) dalam transaksi yang sama:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Pola 3: Base Repository `transaction()` (Kasus Repository Tunggal Sederhana) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**API transaksi yang praktis untuk operasi repository tunggal. Secara internal mendelegasikan ke `withTransaction` milik DAL.**

### Kapan Digunakan {#use-when-2}

- Operasi repository tunggal
- Membutuhkan API yang sederhana dan bersih
- Menginginkan dukungan savepoint dan plugin otomatis

### Fitur {#features-2}

✅ Dukungan savepoint (melalui delegasi DAL)
✅ Propagasi plugin (melalui delegasi DAL)
✅ Antarmuka callback yang sederhana

:::info{title="Detail Implementasi"}
Sejak v0.7.3, `BaseRepository.transaction()` mendelegasikan ke `withTransaction()` milik `@kysera/dal` secara internal, sehingga memberikan dukungan savepoint dan plugin secara penuh. Callback menerima `Transaction<DB>` mentah demi kompatibilitas ke belakang.
:::

### Contoh {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Kapan Menggunakan Pola 1/2 Sebagai Gantinya {#when-to-use-pattern-12-instead}

Gunakan Pola 1 (DAL) atau Pola 2 (ORM) saat Anda membutuhkan:

- Koordinasi beberapa repository dalam satu transaksi
- Akses ke `DbContext` lengkap beserta metadata
- Kontrol eksplisit atas tingkat isolasi

## Pola Executor {#the-executor-pattern}

Kunci dari dukungan transaksi Kysera adalah tipe `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Hal ini memungkinkan factory repository bekerja baik dengan instance basis data biasa maupun transaksi:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Metode Transaksi Repository {#repository-transaction-methods}

### Metode 1: Bundel Repository {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Metode 2: Pola ContextAwareRepository {#method-2-contextawarerepository-pattern}

Pendekatan paling bersih menggunakan kelas abstrak `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Keuntungan:**
- Tidak perlu parameter `executor` di setiap metode
- Type-safe: `withExecutor()` mengembalikan tipe yang sama
- Properti kustom tetap dipertahankan

## Transaksi Bersarang dan Savepoint {#nested-transactions-and-savepoints}

### Savepoint Otomatis (Pola 1 & 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Pola 3 Juga Mendukung Savepoint {#pattern-3-also-supports-savepoints}

`transaction` mendelegasikan ke `withTransaction` milik DAL. Ikat repository ke transaksi luar sebelum melakukan penyarangan (nesting). Memanggil `transaction` lagi pada repository asli akan membuka transaksi independen. Jika pemanggilan bersarang gagal, pengecualian (exception) akan dipropagasikan. Tangkap error yang dapat dipulihkan di dalam callback luar hanya setelah rollback savepoint berhasil.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Validasi Savepoint {#savepoint-validation}

- Nama savepoint dibuat dengan format `kysera_sp_<N>`, di mana `N` berasal dari penghitung monotonik global-proses di `@kysera/dal` — dijamin unik di seluruh tingkat penyarangan
- `@kysera/dal` memvalidasi bahwa penghitung tersebut adalah bilangan bulat positif sebelum membentuk nama savepoint, dan melempar error yang deskriptif jika tidak memenuhi syarat
- Error rollback dicatat beserta konteks lengkap untuk keperluan debugging

### Sintaks Savepoint Khusus Dialek {#dialect-specific-savepoint-syntax}

Hanya MSSQL yang menggunakan sintaks berbeda — PostgreSQL, MySQL, dan SQLite semuanya mendapatkan pernyataan yang identik:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera menangani perbedaan ini secara otomatis berdasarkan dialek yang digunakan.

## Perilaku Plugin dalam Transaksi {#plugin-behavior-in-transactions}

### Dengan `withTransaction` atau ORM `transaction()` {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Dengan Base Repository `transaction()` {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Escape Hatch Transaksi {#transaction-escape-hatch}

Terkadang Anda perlu melewati intersepsi plugin di dalam transaksi:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Kapan menggunakan `getRawDb()`:**
- Operasi admin yang perlu melihat semua data (termasuk data yang di-soft-delete)
- Skrip debugging dan migrasi data
- Kueri audit yang membutuhkan visibilitas data lengkap

## Praktik Terbaik Transaksi {#transaction-best-practices}

### 1. Jaga Transaksi Tetap Singkat {#1-keep-transactions-short}

Minimalkan durasi transaksi untuk menghindari perebutan kunci (lock contention):

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Jangan Campurkan Executor {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Tangani Rollback Secara Eksplisit {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Gunakan Tingkat Isolasi Secara Tepat {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Tangani Error Bersarang Secara Eksplisit {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Hindari Mencampur Pola {#6-avoid-mixing-patterns}

Pilih satu pola untuk setiap cakupan transaksi:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Manajemen Konteks Transaksi {#transaction-context-management}

Saat menggunakan pola DAL atau ORM, konteks transaksi (`DbContext`) membawa executor basis data dan status transaksi:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Hal ini memungkinkan Anda untuk:
- Meneruskan status transaksi melalui kueri DAL fungsional
- Mempertahankan intersepsi plugin di seluruh pemanggilan bersarang

Bentuknya tetap dan readonly — `DbContext` tidak membawa metadata kustom. Untuk opsi plugin per kueri, gunakan `withPluginMetadata()` dari `@kysera/executor`; untuk konteks pengguna/tenant, gunakan konteks RLS (`rlsContext` dari `@kysera/rls`).

## Penanganan Error dan Rollback {#error-handling-and-rollbacks}

### Rollback Otomatis {#automatic-rollback}

Semua pola transaksi secara otomatis melakukan rollback ketika terjadi error:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Rollback Parsial dengan Savepoint {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Pertimbangan Khusus Dialek {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Dukungan penuh untuk semua tingkat isolasi
- Dukungan savepoint yang sangat baik
- Isolasi `SERIALIZABLE` menggunakan SSI (Serializable Snapshot Isolation)
- Mampu menangani konkurensi tinggi dengan baik

### MySQL {#mysql}

- Engine InnoDB diperlukan untuk transaksi
- `READ UNCOMMITTED` dan `SERIALIZABLE` berperilaku berbeda dibandingkan PostgreSQL
- Savepoint didukung di InnoDB
- Engine MyISAM TIDAK mendukung transaksi

### SQLite {#sqlite}

- Dukungan tingkat isolasi terbatas (hanya `SERIALIZABLE` dan `READ UNCOMMITTED`)
- Savepoint didukung sepenuhnya
- Model penulis tunggal (pembacaan konkuren, penulisan eksklusif)
- Pertimbangkan mode WAL untuk konkurensi yang lebih baik

### MSSQL (SQL Server) {#mssql-sql-server}

- Dukungan transaksi penuh dengan semua tingkat isolasi
- Menggunakan `SAVE TRANSACTION` alih-alih `SAVEPOINT`
- Mendukung isolasi snapshot (serupa dengan MVCC milik PostgreSQL)
- Dukungan yang sangat baik untuk transaksi bersarang yang kompleks

## Pengujian dengan Transaksi {#testing-with-transactions}

Gunakan rollback transaksi untuk pengujian yang cepat dan terisolasi:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Kapan Menggunakan Setiap Pola {#when-to-use-each-pattern}

### Gunakan DAL `withTransaction` jika: {#use-dal-withtransaction-if}

✅ Bekerja terutama dengan kueri fungsional
✅ Membutuhkan kontrol transaksi bersarang
✅ Membutuhkan fleksibilitas maksimum
✅ Membangun alur kerja transaksi kustom

### Gunakan ORM `transaction()` jika: {#use-orm-transaction-if}

✅ Menggunakan pola Repository secara ekstensif
✅ Mengoordinasikan beberapa repository
✅ Menginginkan API tingkat tinggi yang bersih
✅ Membutuhkan plugin bersama repository

### Gunakan Base Repository `transaction()` jika: {#use-base-repository-transaction-if}

✅ Repository tunggal, operasi sederhana
✅ Menginginkan propagasi plugin otomatis (mendelegasikan ke DAL secara internal)
✅ Menginginkan dukungan savepoint (melalui delegasi DAL)
✅ Pekerjaan terisolasi dan mandiri

## Panduan Migrasi {#migration-guide}

### Dari Pola Base Repository ke Pola DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Perubahan ini menambahkan:
- ✅ Dukungan savepoint untuk pemanggilan bersarang
- ✅ Propagasi plugin
- ✅ Konsisten dengan pola DAL/ORM

### Pertimbangan Perubahan yang Tidak Kompatibel (Breaking Change) {#breaking-change-considerations}

Perubahan signature dari `Transaction<DB>` menjadi `DbContext<DB>` sangat minimal:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Tambahkan awalan `ctx.db.` pada referensi transaksi — hanya itu saja!

## Sumber Daya Tambahan {#additional-resources}

Untuk contoh implementasi terperinci, lihat:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Nested: `packages/testing/test/transaction.test.ts`

Untuk kendala atau diskusi, kunjungi [repositori GitHub Kysera](https://github.com/kysera-dev/kysera).
