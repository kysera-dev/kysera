---
title: "Repository vs DAL"
description: "Memilih antara pola Repository dan Functional DAL"
slug: "/id/docs/guides/dal-vs-repository"
locale: "id"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs Functional DAL {#repository-vs-functional-dal}

Kysera menawarkan dua pendekatan untuk akses data: **pola Repository** (`@kysera/repository`) dan **Functional DAL** (`@kysera/dal`). Panduan ini membantu Anda memilih pendekatan yang tepat untuk proyek Anda.

## Panduan Keputusan Cepat {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Perbandingan Arsitektur {#architecture-comparison}

### Pola Repository {#repository-pattern}

Pola Repository menyediakan abstraksi akses data **berorientasi objek** di atas tabel basis data:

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

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### Functional DAL {#functional-dal}

Functional DAL menyediakan **fungsi kueri yang dapat dikomposisikan** dengan inferensi tipe otomatis:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Perbandingan Fitur {#feature-comparison}

| Fitur                            | Repository                    | Functional DAL                     |
| -------------------------------- | ----------------------------- | ---------------------------------- |
| **Paradigma**                    | Berorientasi Objek            | Fungsional                         |
| **Tingkat Abstraksi**            | Tinggi (Metode repository)    | Rendah (Fungsi kueri)              |
| **Inferensi Tipe**               | Generik eksplisit             | Otomatis dari kueri                |
| **Plugin Query Interceptor**     | ✅ Bawaan                     | ✅ Bawaan (melalui createExecutor) |
| **Plugin Repository Extension**  | ✅ Bawaan                     | ❌ Tidak didukung                  |
| **Validasi**                     | Bawaan (Zod, Valibot, dll.)   | Manual                             |
| **API Transaksi**                | `repo.transaction()`          | `withTransaction()`                |
| **Ukuran Bundel**                | ~12 KB                        | ~7 KB                              |
| **Kurva Belajar**                | Sedang                        | Curam                              |
| **Boilerplate**                  | Lebih banyak                  | Lebih sedikit                      |
| **Tree-Shaking**                 | Sedang                        | Sangat baik                        |
| **Pengujian**                    | Mock repository               | Mock fungsi/konteks                |
| **Dukungan Plugin**              | Penuh                         | Melalui createExecutor             |

## Pendalaman Arsitektur {#architecture-deep-dive}

Memahami cara kerja plugin dengan kedua pola memerlukan pemeriksaan arsitektur internalnya.

### Arsitektur Sistem Plugin {#the-plugin-system-architecture}

Sistem plugin Kysera memiliki dua mekanisme yang berbeda:

1. **Query Interceptors** (`interceptQuery`) - Memodifikasi query builder sebelum eksekusi
2. **Repository Extensions** (`extendRepository`) - Menambahkan metode baru ke repository

Kedua pola mendukung **query interceptor** melalui `@kysera/executor`. Hanya Repository yang mendukung **repository extension**.

### Model Intersepsi Plugin {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Bagaimana KyseraExecutor Mengaktifkan Plugin DAL {#how-kyseraexecutor-enables-dal-plugins}

Fungsi `createQuery` menerima Kysely mentah atau `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` mengenali `DbContext` yang sudah ada berdasarkan penanda `DB_CONTEXT_SYMBOL` dan meneruskannya tanpa perubahan; hal lain (Kysely mentah atau `KyseraExecutor`) dibungkus dengan `createContext`.

Saat Anda meneruskan `KyseraExecutor` ke kueri DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` adalah sebuah **Proxy** yang mengintersep pemanggilan `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL), dan `mergeInto`, menerapkan semua hook `interceptQuery` plugin sebelum mengembalikan query builder.

### Perbedaan Teknis {#the-technical-difference}

| Aspek                     | Repository                                | DAL dengan createExecutor              | DAL tanpa createExecutor               |
| ------------------------- | ----------------------------------------- | -------------------------------------- | -------------------------------------- |
| **Pembuatan Kueri**       | Melalui metode repository                 | Pemanggilan `ctx.db.xxx()` langsung    | Pemanggilan `ctx.db.xxx()` langsung    |
| **Titik Intersepsi**      | KyseraExecutor Proxy                      | KyseraExecutor Proxy                   | Tidak ada                              |
| **Query Interceptors**    | ✅ Didukung                               | ✅ Didukung                            | ❌ Tidak tersedia                      |
| **Repository Extensions** | ✅ Didukung                               | ❌ Tidak tersedia                      | ❌ Tidak tersedia                      |
| **Ekstensi Metode**       | `extendRepository` membungkus metode CRUD | N/A - tidak ada metode untuk dibungkus | N/A - tidak ada metode untuk dibungkus |

## Sistem Plugin {#plugin-system}

### Arsitektur Plugin {#plugin-architecture}

Plugin Kysera memiliki dua mekanisme integrasi:

1. **Query Interceptors** (`interceptQuery`) - Bekerja dengan Repository maupun DAL (melalui `KyseraExecutor`)
2. **Repository Extensions** (`extendRepository`) - Hanya bekerja dengan pola Repository

### Cara Kerja Plugin {#how-plugins-work}

Plugin didefinisikan dengan antarmuka berikut:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Perilaku Plugin Berdasarkan Pola {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                                | DAL dengan KyseraExecutor               | DAL tanpa KyseraExecutor         |
| ----------------------- | --------------------------------------------------------- | --------------------------------------- | -------------------------------- |
| **@kysera/soft-delete** | Otomatis memfilter `deleted_at IS NULL` + metode ekstensi | Otomatis memfilter `deleted_at IS NULL` | Harus memfilter secara manual    |
| **@kysera/timestamps**  | Otomatis mengatur `created_at`/`updated_at`               | N/A (menggunakan `extendRepository`)    | Harus mengatur secara manual     |
| **@kysera/audit**       | Otomatis mencatat semua perubahan + metode ekstensi       | N/A (menggunakan `extendRepository`)    | Harus mencatat secara manual     |
| **@kysera/rls**         | Otomatis memfilter berdasarkan tenant, memvalidasi akses  | Otomatis memfilter berdasarkan tenant   | Konteks tersedia, filter manual  |

**Poin Penting:** Plugin yang hanya menggunakan `interceptQuery` (seperti pemfilteran soft-delete dan pemfilteran RLS) bekerja dengan DAL saat menggunakan `KyseraExecutor`. Plugin yang bergantung pada `extendRepository` (seperti metode `restoreFromAudit()` pada audit atau pengaturan otomatis pada timestamps) hanya bekerja dengan Repository.

### Contoh: Soft Delete {#example-soft-delete}

**Repository (pemfilteran otomatis + metode ekstensi):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL dengan createExecutor (hanya pemfilteran otomatis):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL tanpa createExecutor (pemfilteran manual):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Kompatibilitas RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository dengan RLS {#repository-with-rls}

RLS bekerja secara mulus dengan Repository (pemfilteran otomatis + validasi):

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL dengan RLS (melalui createExecutor) {#dal-with-rls-via-createexecutor}

Pemfilteran RLS bekerja secara otomatis dengan `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL tanpa createExecutor (pemfilteran manual) {#dal-without-createexecutor-manual-filtering}

Tanpa `createExecutor`, konteks RLS tersedia tetapi pemfilteran dilakukan secara manual:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Dukungan Fitur RLS {#rls-feature-support}

| Fitur RLS                       | Repository | DAL dengan createExecutor   | DAL tanpa createExecutor |
| ------------------------------- | ---------- | --------------------------- | ------------------------ |
| `rlsContext.runAsync()`         | ✅ Ya      | ✅ Ya                       | ✅ Ya                    |
| `rlsContext.getContextOrNull()` | ✅ Ya      | ✅ Ya                       | ✅ Ya                    |
| `rlsContext.asSystemAsync()`    | ✅ Ya      | ✅ Ya                       | ✅ Ya                    |
| Pemfilteran SELECT otomatis     | ✅ Ya      | ✅ Ya                       | ❌ Tidak                 |
| Validasi mutasi otomatis        | ✅ Ya      | ❌ Tidak (metode ekstensi)  | ❌ Tidak                 |
| `repo.withoutRLS()`             | ✅ Ya      | ❌ Tidak (metode ekstensi)  | ❌ Tidak                 |
| `repo.canAccess()`              | ✅ Ya      | ❌ Tidak (metode ekstensi)  | ❌ Tidak                 |

## Penanganan Transaksi {#transaction-handling}

Kedua pola mendukung transaksi, tetapi dengan API yang berbeda:

### Transaksi Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Transaksi DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Menggabungkan Kedua Pola (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Anda dapat menggunakan kedua pola dalam aplikasi yang sama dengan pola **CQRS-lite** melalui `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Pola CQRS-lite"}
Metode `orm.transaction()` membuat `DbContext` yang bekerja dengan pola Repository maupun DAL. Keduanya berbagi query interceptor yang sama, memastikan perilaku yang konsisten. Repository secara tambahan mendapatkan metode ekstensi dari plugin.
:::

:::warning{title="Repository tidak bergabung ke transaksi secara otomatis"}
Repository yang dibuat dengan `orm.createRepository()` tetap terikat pada executor dasar. Memanggil `userRepo.create()` secara langsung di dalam `orm.transaction()` akan berjalan **di luar** transaksi — penulisan tersebut tidak akan di-rollback bersamanya. Selalu ikat ulang dengan `repo.withTransaction(trx)` di dalam callback; repository yang diikat ulang tetap mempertahankan semua plugin.
:::

## Kapan Menggunakan Setiap Pola {#when-to-use-each-pattern}

### Gunakan Repository Saat: {#use-repository-when}

- Anda membutuhkan **metode ekstensi repository** (`restoreFromAudit()`, timestamp repository otomatis)
- Anda membutuhkan **validasi otomatis** (Zod, Valibot, dll.) pada semua operasi
- Tim Anda lebih menyukai **pola OOP**
- Anda menginginkan **API yang konsisten** di seluruh tabel
- Anda membangun **arsitektur berlapis tradisional**
- Anda membutuhkan query interceptor SEKALIGUS metode ekstensi dari plugin

### Gunakan DAL dengan createExecutor Saat: {#use-dal-with-createexecutor-when}

- Anda membutuhkan **plugin query interceptor** (pemfilteran soft-delete, pemfilteran RLS)
- Anda membutuhkan **kueri kustom yang kompleks** di luar CRUD
- Anda lebih menyukai pola **pemrograman fungsional**
- Anda menginginkan **inferensi tipe maksimal** dari kueri
- **Ukuran bundel** sangat krusial (7 KB vs 12 KB untuk repository)
- Anda menggunakan **Vertical Slice Architecture**
- Anda ingin kueri **ditempatkan berdekatan (colocated)** dengan kode fitur
- Anda tidak membutuhkan metode ekstensi repository

### Gunakan DAL tanpa createExecutor Saat: {#use-dal-without-createexecutor-when}

- Anda tidak membutuhkan plugin apa pun
- Anda menginginkan **overhead minimal** dan akses Kysely langsung
- Anda membangun operasi CRUD sederhana
- Fungsionalitas plugin dapat diimplementasikan secara manual saat dibutuhkan

### Gunakan Keduanya Saat: {#use-both-when}

- Repository untuk **operasi tulis** dengan dukungan plugin penuh (create, update, delete)
- DAL untuk **operasi baca yang kompleks** (laporan, analitik, agregasi)
- Anda ingin berbagi plugin melalui `createExecutor` di kedua pola
- Tim yang berbeda memiliki preferensi yang berbeda
- Melakukan migrasi dari satu pola ke pola lainnya secara bertahap

## Panduan Migrasi {#migration-guide}

### Dari Repository ke DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### Dari DAL ke Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Praktik Terbaik {#best-practices}

### Untuk Repository {#for-repository}

1. **Jaga repository tetap ringkas** - hanya akses data, tanpa logika bisnis
2. **Gunakan pola factory** untuk injeksi dependensi
3. **Definisikan skema yang jelas** untuk operasi create/update
4. **Jangan mengurutkan plugin secara manual** - urutan eksekusi berasal dari `priority` plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), bukan dari urutan array

### Untuk DAL {#for-dal}

1. **Buat fungsi kueri yang dapat digunakan kembali** untuk operasi umum
2. **Gunakan utilitas komposisi** (`compose`, `parallel`, `chain`)
3. **Buat helper middleware** untuk kebutuhan lintas aspek
4. **Gunakan `createTransactionalQuery`** untuk operasi yang memerlukan transaksi

### Untuk Keduanya {#for-both}

1. **Pilih satu pola sebagai pola utama** untuk menghindari kebingungan
2. **Dokumentasikan pilihan Anda** di README proyek
3. **Tetap konsisten** di dalam setiap modul/fitur
4. **Lakukan pengujian secara menyeluruh** - kedua pola memiliki pendekatan pengujian yang berbeda

## Lihat Juga {#see-also}

- [API Repository](/id/docs/api/repository) - Referensi pola Repository
- [API DAL](/id/docs/api/dal) - Referensi DAL fungsional
- [Ikhtisar Plugin](/id/docs/plugins/overview) - Arsitektur sistem plugin
- [Plugin RLS](/id/docs/plugins/rls) - Row-Level Security
- [Praktik Terbaik](/id/docs/guides/best-practices) - Pola produksi
